// ============================================================
// lib/db/gala/members.ts — decide member vs non-member price per attendee
//
// An attendee gets the member price only when the MemberID they typed AND the
// last name match an active (or lifetime) member. Everything else pays the
// non-member price — a typo costs $10, it never blocks the registration.
// ============================================================

import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { teamFromDistrict, type MemberCheck } from '@/lib/gala-shared'
import { GalaError } from './types'

const PRICED_AS_MEMBER = new Set(['active', 'lifetime'])

export interface MemberClaim {
  memberId: string | null | undefined
  lastName: string
}

export interface MemberCheckResult {
  check:    MemberCheck
  /** set only when the ID + last name matched (whatever the status) */
  memberId: string | null
  /** gala Team from the member's District — only when the ID + last name matched */
  team?:    string
}

/** Same comparison the DB collation (utf8mb4_unicode_ci) makes: case- and accent-insensitive. */
function sameName(a: string, b: string): boolean {
  return a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0
}

export function normalizeMemberId(raw: string | null | undefined): string | null {
  const id = (raw ?? '').trim().toUpperCase()
  if (!id) return null
  // Member IDs are a letter + digits (A0123). On a phone keyboard people type
  // the letter O for zero (tester typed "A066o"), so fix look-alikes in the
  // digit part only — the leading letter is left alone.
  return id[0] + id.slice(1).replace(/O/g, '0').replace(/[IL]/g, '1')
}

/**
 * Check every claim with ONE query. MemberID is compared with `IN (...)` on
 * the indexed column; the last name is compared in JS rather than wrapping the
 * column in LOWER()/TRIM() (CLAUDE.md: that drops the index).
 */
export async function checkMembers(claims: MemberClaim[]): Promise<MemberCheckResult[]> {
  const ids = Array.from(new Set(claims.map(c => normalizeMemberId(c.memberId)).filter(Boolean))) as string[]
  const found = new Map<string, { lastName: string; status: string; district: string }>()

  if (ids.length) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT MemberID, LastName, Status, District FROM members WHERE MemberID IN (${ids.map(() => '?').join(',')})`,
      ids
    )
    for (const r of rows) {
      found.set(String(r.MemberID).toUpperCase(), { lastName: String(r.LastName ?? ''), status: String(r.Status ?? ''), district: String(r.District ?? '') })
    }
  }

  return claims.map(c => {
    const id = normalizeMemberId(c.memberId)
    if (!id) return { check: 'nonmember', memberId: null }
    const m = found.get(id)
    if (!m || !sameName(m.lastName, c.lastName)) return { check: 'unverified', memberId: null }
    const team = teamFromDistrict(m.district)
    return PRICED_AS_MEMBER.has(m.status)
      ? { check: 'member', memberId: id, team }
      : { check: 'inactive', memberId: id, team }
  })
}

export interface SessionMemberProfile {
  memberId:  string
  firstName: string
  lastName:  string
  email:     string
  wechatId:  string | null
  status:    string
  district:  string
}

/** The signed-in member's own row — the registrant's name comes from here, not the form. */
export async function getSessionMemberProfile(memberId: string): Promise<SessionMemberProfile | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT MemberID, FirstName, LastName, Email, WeChatID, Status, District FROM members WHERE MemberID = ? LIMIT 1',
    [memberId]
  )
  const r = rows[0]
  if (!r) return null
  return {
    memberId:  String(r.MemberID),
    firstName: String(r.FirstName ?? ''),
    lastName:  String(r.LastName ?? ''),
    email:     String(r.Email ?? ''),
    wechatId:  r.WeChatID ? String(r.WeChatID) : null,
    status:    String(r.Status ?? ''),
    district:  String(r.District ?? ''),
  }
}

export interface PersonKey {
  firstName: string
  lastName:  string
  /** verified MemberID, if any */
  memberId:  string | null
}

/** Same person by name: trimmed, inner spaces collapsed, case-insensitive. */
export function nameKey(p: { firstName: string; lastName: string }): string {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
  return `${norm(p.firstName)}|${norm(p.lastName)}`
}

const display = (p: { firstName: string; lastName: string }) => `${p.firstName.trim()} ${p.lastName.trim()}`

/**
 * One person, one seat (real events): nobody may appear twice in the same cart,
 * by MemberID or by full name.
 */
export function assertNoDuplicatesInCart(people: PersonKey[]): void {
  const ids = new Set<string>()
  const names = new Set<string>()
  for (const p of people) {
    const key = nameKey(p)
    if ((p.memberId && ids.has(p.memberId)) || names.has(key)) {
      throw new GalaError(400, {
        en: `${display(p)} is listed more than once.`,
        zh: `${display(p)} 被重复填写。`,
      }, 'duplicate_person')
    }
    if (p.memberId) ids.add(p.memberId)
    names.add(key)
  }
}

/**
 * One person, one seat (real events): nobody in `people` may already hold a
 * seat on another order — paid, or in a live checkout. Matched by verified
 * MemberID, and by full name for everyone (non-members have no ID). The name
 * comparison relies on the utf8mb4_unicode_ci collation (case-insensitive);
 * input is trimmed in JS, never the column.
 */
export async function assertNotAlreadyRegistered(
  eventId: number, people: PersonKey[], excludeOrderId: string, db: Pool | PoolConnection = pool
): Promise<void> {
  if (!people.length) return
  const ids = people.map(p => p.memberId).filter((x): x is string => !!x)
  const nameClauses = people.map(() => '(a.first_name = ? AND a.last_name = ?)').join(' OR ')
  const idClause = ids.length ? ` OR a.member_id IN (${ids.map(() => '?').join(',')})` : ''
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT DISTINCT a.first_name, a.last_name, a.member_id
       FROM gala_attendees a
       JOIN gala_orders o ON o.order_id = a.order_id
      WHERE o.event_id = ?
        AND o.order_id <> ?
        AND a.cancelled_at IS NULL
        AND (o.status = 'paid'
             OR (o.status = 'checkout' AND o.checkout_expires_at > UTC_TIMESTAMP()))
        AND (${nameClauses}${idClause})`,
    [eventId, excludeOrderId,
     ...people.flatMap(p => [p.firstName.trim().replace(/\s+/g, ' '), p.lastName.trim().replace(/\s+/g, ' ')]),
     ...ids])
  if (!rows.length) return
  const who = rows.map(r => `${r.first_name} ${r.last_name}`).join(', ')
  throw new GalaError(409, {
    en: `Already registered for this event: ${who}. If this is a different person with the same name, add a middle name or initial.`,
    zh: `以下人员已报名本次活动：${who}。如果是同名的另一个人，请加上中间名或首字母以示区分。`,
  }, 'already_registered')
}
