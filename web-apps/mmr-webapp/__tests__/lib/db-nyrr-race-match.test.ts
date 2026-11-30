/**
 * Unit tests for lib/db/nyrr-race-match.ts — "find me in one race".
 *
 * linkRunnerFromEvent() is the security boundary: `runnerId` comes from the
 * browser, so it must only ever write the row the lookup itself resolves to.
 * The lookup must never reveal a row that belongs to another member.
 */

jest.mock('@/lib/db/connection', () => ({
  __esModule: true,
  default: { execute: jest.fn(), getConnection: jest.fn() },
  pool: { getConnection: jest.fn() },
  getDb: jest.fn(),
}))

import {
  findRunnerInEvent,
  impliedBirthYear,
  linkRunnerFromEvent,
  listMatchableEvents,
  raceMatchQuerySchema,
} from '@/lib/db/nyrr-race-match'
import db from '@/lib/db/connection'

const mockExecute = db.execute as unknown as jest.Mock

const row = (over: Record<string, unknown> = {}) => ({
  id: 900,
  event_id: 87,
  event_name: 'Brooklyn Half',
  event_date: '2026-05-16',
  event_url: null,
  distance: '13.1 mi',
  bib_number: '1234',
  finish_time: '1:45:00',
  pace: '8:01',
  overall_place: 5000,
  gender_place: 2000,
  age_grade_percent: '60.00',
  age: 36,
  match_method: 'unmatched',
  runner_name: 'Yi Wan',
  event_year: 2026,
  mmr_member_id: null,
  ...over,
})

beforeEach(() => jest.clearAllMocks())

describe('raceMatchQuerySchema', () => {
  it('accepts a bib and strips a leading #', () => {
    const r = raceMatchQuerySchema.safeParse({ eventId: 87, bib: ' #1234 ' })
    expect(r.success && r.data.bib).toBe('1234')
  })
  it('accepts name + age', () => {
    expect(raceMatchQuerySchema.safeParse({ eventId: 87, name: 'Yi Wan', age: 36 }).success).toBe(true)
  })
  it.each([
    [{ eventId: 87 }],
    [{ eventId: 87, bib: '   ' }],
    [{ eventId: 87, name: 'Yi Wan' }],
    [{ eventId: 87, name: 'Y', age: 36 }],
    [{ eventId: 87, name: 'Yi Wan', age: 3 }],
    [{ eventId: 0, bib: '1' }],
    [{ bib: '1' }],
  ])('rejects %j', q => {
    expect(raceMatchQuerySchema.safeParse(q).success).toBe(false)
  })
})

describe('listMatchableEvents', () => {
  it('lists only completed past races with results, and flags team-only imports', async () => {
    mockExecute.mockResolvedValueOnce([[
      { id: 1, event_name: 'A', event_date: '2026-05-16', distance: null, load_mode: 'full' },
      { id: 2, event_name: 'B', event_date: '2019-04-01', distance: '5K', load_mode: 'mmr_only' },
    ]])
    const events = await listMatchableEvents()
    const [sql] = mockExecute.mock.calls[0]
    expect(sql).toContain("processing_status = 'Completed'")
    expect(sql).toContain('result_count > 0')
    expect(sql).toContain('event_date < CURDATE()')
    expect(events.map(e => e.fullField)).toEqual([true, false])
  })
})

describe('findRunnerInEvent', () => {
  it('looks a bib up within the chosen event only', async () => {
    mockExecute.mockResolvedValueOnce([[row()]])
    const out = await findRunnerInEvent('A0042', { eventId: 87, bib: '1234' })
    const [sql, params] = mockExecute.mock.calls[0]
    expect(sql).toContain('ner.nyrr_event_id = ? AND ner.bib_number = ?')
    expect(params).toEqual([87, '1234'])
    expect(out).toMatchObject({ status: 'found', match: { id: 900, runnerName: 'Yi Wan', eventYear: 2026 } })
  })

  it('matches name + age without wrapping indexed columns in functions', async () => {
    mockExecute.mockResolvedValueOnce([[row()]])
    await findRunnerInEvent('A0042', { eventId: 87, name: '  Yi   Wan ', age: 36 })
    const [sql, params] = mockExecute.mock.calls[0]
    expect(sql).not.toMatch(/LOWER\(|TRIM\(/)
    expect(sql).toContain('ABS(ner.age - ?) <= ?')
    expect(params).toEqual([87, 'Yi Wan', 'Yi', 'Yi', 'Wan', 36, 1])
  })

  it('reports not_found when nothing matches', async () => {
    mockExecute.mockResolvedValueOnce([[]])
    expect(await findRunnerInEvent('A0042', { eventId: 87, bib: '9' })).toEqual({ status: 'not_found' })
  })

  it('reports taken — with no details — when the row belongs to another member', async () => {
    mockExecute.mockResolvedValueOnce([[row({ mmr_member_id: 'A0099' })]])
    expect(await findRunnerInEvent('A0042', { eventId: 87, bib: '1234' })).toEqual({ status: 'taken' })
  })

  it('reports ambiguous when several unlinked runners match', async () => {
    mockExecute.mockResolvedValueOnce([[row(), row({ id: 901, bib_number: '77' })]])
    expect(await findRunnerInEvent('A0042', { eventId: 87, name: 'Yi Wan', age: 36 }))
      .toEqual({ status: 'ambiguous' })
  })

  it('prefers the row already linked to this member', async () => {
    mockExecute.mockResolvedValueOnce([[row(), row({ id: 902, mmr_member_id: 'A0042' })]])
    const out = await findRunnerInEvent('A0042', { eventId: 87, name: 'Yi Wan', age: 36 })
    expect(out).toMatchObject({ status: 'found', match: { id: 902 } })
  })

  it('ignores a row taken by someone else when one unlinked row remains', async () => {
    mockExecute.mockResolvedValueOnce([[row({ mmr_member_id: 'A0099' }), row({ id: 903 })]])
    const out = await findRunnerInEvent('A0042', { eventId: 87, name: 'Yi Wan', age: 36 })
    expect(out).toMatchObject({ status: 'found', match: { id: 903 } })
  })
})

describe('linkRunnerFromEvent', () => {
  const q = { eventId: 87, bib: '1234' }

  it('links the row the lookup resolves to, guarded, and refreshes the event count', async () => {
    mockExecute
      .mockResolvedValueOnce([[row()]])              // lookup
      .mockResolvedValueOnce([{ affectedRows: 1 }])  // UPDATE
      .mockResolvedValueOnce([{}])                   // count refresh
    const linked = await linkRunnerFromEvent('A0042', q, 900)
    expect(linked?.id).toBe(900)

    const [sql, params] = mockExecute.mock.calls[1]
    expect(sql).toContain("match_method = 'manual'")
    expect(sql).toContain('(mmr_member_id IS NULL OR mmr_member_id = ?)')
    expect(params).toEqual(['A0042', 'member:A0042', 900, 87, 'A0042'])
    expect(mockExecute.mock.calls[2][0]).toContain('mmr_matched_count')
  })

  it('writes nothing when the posted id is not the row the lookup found', async () => {
    mockExecute.mockResolvedValueOnce([[row()]])
    expect(await linkRunnerFromEvent('A0042', q, 12345)).toBeNull()
    expect(mockExecute).toHaveBeenCalledTimes(1)
  })

  it('writes nothing when the row is taken', async () => {
    mockExecute.mockResolvedValueOnce([[row({ mmr_member_id: 'A0099' })]])
    expect(await linkRunnerFromEvent('A0042', q, 900)).toBeNull()
    expect(mockExecute).toHaveBeenCalledTimes(1)
  })

  it('returns null when the row was claimed between lookup and UPDATE', async () => {
    mockExecute.mockResolvedValueOnce([[row()]]).mockResolvedValueOnce([{ affectedRows: 0 }])
    expect(await linkRunnerFromEvent('A0042', q, 900)).toBeNull()
    expect(mockExecute).toHaveBeenCalledTimes(2)
  })
})

describe('impliedBirthYear', () => {
  it('is event year minus age', () => expect(impliedBirthYear({ eventYear: 2026, age: 36 })).toBe(1990))
  it.each([[{ eventYear: 2026, age: 0 }], [{ eventYear: 2026, age: null }], [{ eventYear: null, age: 36 }]])(
    'is null without a usable age/year: %j', m => expect(impliedBirthYear(m)).toBeNull())
})
