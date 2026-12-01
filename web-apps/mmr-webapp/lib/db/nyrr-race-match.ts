// ============================================================
// lib/db/nyrr-race-match.ts — "find me in one race" self-service matching
//
// A member who isn't linked yet picks ONE race they ran and gives either their
// bib number or the name + age NYRR recorded. We look for exactly that runner
// row and tell them whether it was found. Linking still requires an explicit
// confirm, and the confirm re-runs the same lookup server-side — the runner id
// from the browser is never trusted on its own.
//
// A confirmed race is much stronger evidence than a free-typed name, so on
// confirm the row's runner_name becomes the member's NYRRRunnerName (and the
// event-year − age becomes YearBorn when they have none), which then feeds the
// existing name+birth-year candidate search for their other races.
// ============================================================

import type { RowDataPacket } from 'mysql2'
import { z } from 'zod'
import db from '@/lib/db/connection'
import {
  AGE_TOLERANCE,
  RESULT_COLUMNS,
  type MemberResult,
  type ResultRow,
  refreshMatchedCounts,
  toResult,
} from '@/lib/db/nyrr-results'

/** Ambiguous name matches beyond this are pointless to fetch — we ask for the bib. */
const MAX_NAME_HITS = 5

export interface MatchableEvent {
  id: number
  name: string
  date: string
  distance: string | null
  /**
   * false for load_mode='mmr_only' events (2018–2024): only runners who were
   * registered under team MMR were imported, so a member who ran unattached
   * genuinely isn't in our data for that race.
   */
  fullField: boolean
}

interface EventRow extends RowDataPacket {
  id: number
  event_name: string
  event_date: string
  distance: string | null
  load_mode: 'full' | 'mmr_only'
}

/** Past races whose results have been imported, newest first. */
export async function listMatchableEvents(): Promise<MatchableEvent[]> {
  const [rows] = await db.execute<EventRow[]>(
    `SELECT id, event_name, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date,
            distance, load_mode
     FROM nyrr_events
     WHERE processing_status = 'Completed'
       AND result_count > 0
       AND event_date IS NOT NULL
       AND event_date < CURDATE()
     ORDER BY event_date DESC, event_name ASC`
  )
  return rows.map(r => ({
    id: r.id,
    name: r.event_name,
    date: String(r.event_date),
    distance: r.distance,
    fullField: r.load_mode !== 'mmr_only',
  }))
}

/** Bib OR name + age. Shared by the lookup and confirm routes (route files can't export it). */
export const raceMatchQuerySchema = z
  .object({
    eventId: z.number().int().positive(),
    // "#1234" is how bibs are usually written; the column holds "1234".
    bib: z.string().max(21).transform(s => s.trim().replace(/^#\s*/, '')).optional(),
    name: z.string().trim().max(100).optional(),
    age: z.number().int().min(5).max(100).optional(),
  })
  .refine(q => (q.bib ? q.bib.length > 0 : (q.name?.length ?? 0) >= 2 && q.age != null), {
    message: 'Provide a bib number, or your name and age on race day',
  })

export type RaceMatchQuery = z.infer<typeof raceMatchQuerySchema>

export interface RaceMatch extends MemberResult {
  runnerName: string
  eventYear: number | null
}

export type RaceMatchOutcome =
  | { status: 'found'; match: RaceMatch }
  | { status: 'not_found' }
  /** Several runners share that name/age in this race — ask for the bib. */
  | { status: 'ambiguous' }
  /** The only matching row is linked to a different member. Never say whom. */
  | { status: 'taken' }

interface MatchRow extends ResultRow {
  runner_name: string
  event_year: number | null
  mmr_member_id: string | null
}

function toMatch(row: MatchRow): RaceMatch {
  return { ...toResult(row), runnerName: row.runner_name, eventYear: row.event_year }
}

/**
 * Look for the member in one race.
 *
 * Bib hits the (nyrr_event_id, bib_number) unique key, so it is exact. Name uses
 * plain `=` against the indexed, already case-insensitive columns — never wrap
 * them in LOWER()/TRIM() (see findRunnerCandidates). Age is matched within
 * ±AGE_TOLERANCE because NYRR's recorded age is noisy around birthdays.
 */
export async function findRunnerInEvent(
  memberId: string,
  query: RaceMatchQuery
): Promise<RaceMatchOutcome> {
  const select = `SELECT ${RESULT_COLUMNS}, ner.runner_name,
       COALESCE(ne.event_year, YEAR(ne.event_date)) AS event_year,
       ner.mmr_member_id
     FROM nyrr_event_runners ner
     JOIN nyrr_events ne ON ne.id = ner.nyrr_event_id`

  let rows: MatchRow[]
  if (query.bib) {
    ;[rows] = await db.execute<MatchRow[]>(
      `${select} WHERE ner.nyrr_event_id = ? AND ner.bib_number = ? LIMIT 1`,
      [query.eventId, query.bib]
    )
  } else {
    const fullName = (query.name ?? '').trim().replace(/\s+/g, ' ')
    const tokens = fullName.split(' ')
    const first = tokens.length > 1 ? tokens[0] : null
    const last = tokens.length > 1 ? tokens[tokens.length - 1] : null
    ;[rows] = await db.execute<MatchRow[]>(
      `${select}
       WHERE ner.nyrr_event_id = ?
         AND (ner.runner_name = ? OR (? IS NOT NULL AND ner.first_name = ? AND ner.last_name = ?))
         AND (ner.age IS NULL OR ner.age = 0 OR ABS(ner.age - ?) <= ?)
       LIMIT ${MAX_NAME_HITS}`,
      [query.eventId, fullName, first, first, last, query.age ?? null, AGE_TOLERANCE]
    )
  }

  if (!rows.length) return { status: 'not_found' }

  const mine = rows.find(r => r.mmr_member_id === memberId)
  if (mine) return { status: 'found', match: toMatch(mine) }

  const open = rows.filter(r => r.mmr_member_id == null)
  if (!open.length) return { status: 'taken' }
  if (open.length > 1) return { status: 'ambiguous' }
  return { status: 'found', match: toMatch(open[0]) }
}

/**
 * Link the confirmed row. `runnerId` comes from the browser, so the lookup is
 * re-run with the same query and must resolve to exactly that row; the UPDATE
 * re-asserts the ownership guard so a row claimed meanwhile is never stolen.
 * Returns the linked match, or null when the re-check fails.
 */
export async function linkRunnerFromEvent(
  memberId: string,
  query: RaceMatchQuery,
  runnerId: number
): Promise<RaceMatch | null> {
  const outcome = await findRunnerInEvent(memberId, query)
  if (outcome.status !== 'found' || outcome.match.id !== runnerId) return null

  const [result] = await db.execute(
    `UPDATE nyrr_event_runners
     SET mmr_member_id = ?, match_method = 'manual',
         matched_by = ?, matched_at = NOW()
     WHERE id = ? AND nyrr_event_id = ?
       AND (mmr_member_id IS NULL OR mmr_member_id = ?)`,
    [memberId, `member:${memberId}`, runnerId, query.eventId, memberId]
  )
  if (((result as { affectedRows?: number }).affectedRows ?? 0) === 0) return null

  await refreshMatchedCounts([query.eventId])
  return outcome.match
}

/** event_year − age, or null when NYRR recorded no usable age. */
export function impliedBirthYear(match: Pick<RaceMatch, 'eventYear' | 'age'>): number | null {
  if (match.eventYear == null || match.age == null || match.age <= 0) return null
  return match.eventYear - match.age
}
