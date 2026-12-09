/**
 * @jest-environment node
 */
/**
 * Portal "Add a family member" (decided 12-08: active at once; an existing
 * email is MOVED into the family). Guards that keep the move from being a way
 * to take someone else's record: name must match, not in another family, and
 * their membership must not run past the family's.
 */
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/db/members', () => ({ createNewMember: jest.fn() }))

import { pool } from '@/lib/db/connection'
import { createNewMember } from '@/lib/db/members'
import { addFamilyMember, getMyFamily, namesMatch } from '@/lib/db/family-self'
import { validateAddFamily } from '@/lib/family-shared'

const ADDER = { MemberID: 'A0639', Email: 'x@example.com', Type: 'Family', Status: 'active', FamilyID: 'B087', District: 'Queens', Expiration: '2027-03-31' }
const INPUT = { firstName: 'Jason', lastName: 'Wang', email: 'jason@example.com', district: '' }

let conn: Record<string, jest.Mock>
function mockDb({ adder = ADDER as Record<string, unknown> | null, family = 1, existing = null as Record<string, unknown> | null, locked = 1 } = {}) {
  ;(pool.execute as jest.Mock).mockImplementation(async (sql: string) => {
    if (/WHERE MemberID = \? LIMIT 1/.test(sql)) return [adder ? [adder] : []]
    if (/WHERE FamilyID = \? ORDER BY/.test(sql)) return [Array.from({ length: family }, (_, i) => ({ MemberID: i ? `A09${i}` : 'A0639', FirstName: 'F', LastName: 'L', District: null }))]
    if (/WHERE Email = \?/.test(sql)) return [existing ? [existing] : []]
    return [[]]
  })
  conn = {
    beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn().mockResolvedValue(undefined), release: jest.fn(),
    query: jest.fn(async (sql: string) => (/FOR UPDATE/.test(sql) ? [Array.from({ length: locked }, () => ({}))] : [[]])),
    execute: jest.fn().mockResolvedValue([{ affectedRows: 1 }]),
  }
  ;(pool.getConnection as jest.Mock).mockResolvedValue(conn)
  ;(createNewMember as jest.Mock).mockResolvedValue({ memberId: 'A0700' })
}

beforeEach(() => jest.clearAllMocks())

describe('who can add', () => {
  it('an individual member cannot', async () => {
    mockDb({ adder: { ...ADDER, Type: 'Individual' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'not_family' })
  })
  it('Type Family with an empty FamilyID cannot (526 rows hold FamilyID = "")', async () => {
    mockDb({ adder: { ...ADDER, FamilyID: '' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'not_family' })
  })
  it('a lapsed family member cannot', async () => {
    mockDb({ adder: { ...ADDER, Status: 'inactive' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'not_active' })
  })
  it('a full family (4) cannot, and nothing is created', async () => {
    mockDb({ family: 4 })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'full' })
    expect(createNewMember).not.toHaveBeenCalled()
  })
})

describe('new person', () => {
  it('creates a record, then copies the family membership under a lock with @internal_proc', async () => {
    mockDb()
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: true, memberId: 'A0700', mode: 'created' })
    expect(createNewMember).toHaveBeenCalledWith({ email: 'jason@example.com', firstName: 'Jason', lastName: 'Wang', membershipType: 'family' })
    const q = conn.query.mock.calls.map(c => c[0])
    expect(q).toEqual(expect.arrayContaining([expect.stringMatching(/FOR UPDATE/), 'SET @internal_proc = 1', 'SET @internal_proc = NULL']))
    const [upd, params] = conn.execute.mock.calls[0]
    expect(upd).toMatch(/JOIN members s ON s.MemberID = \?/)
    expect(upd).toMatch(/t.Expiration = s.Expiration/)
    expect(params).toEqual(['A0639', 'Queens', 'A0700'])  // district falls back to the adder's
    const [log, logParams] = conn.execute.mock.calls[1]
    expect(log).toMatch(/INSERT INTO activity_log/)
    expect(logParams[3]).toBe('by=A0639,family_id=B087,mode=created')
    expect(conn.commit).toHaveBeenCalled()
  })

  it('a cap race lost under the lock rolls back and says full', async () => {
    mockDb({ locked: 4 })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'full' })
    expect(conn.rollback).toHaveBeenCalled()
    expect(conn.execute).not.toHaveBeenCalled()
  })
})

describe('existing email', () => {
  const REC = { MemberID: 'A0500', FirstName: 'Jason', LastName: 'Wang', FamilyID: '', Expiration: '2026-03-31' }

  it('is moved into the family when the name matches (either order) and nothing is created', async () => {
    mockDb({ existing: { ...REC, FirstName: 'wang', LastName: 'JASON' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: true, memberId: 'A0500', mode: 'moved' })
    expect(createNewMember).not.toHaveBeenCalled()
    expect(conn.execute.mock.calls[0][1]).toEqual(['A0639', 'Queens', 'A0500'])
  })
  it('name mismatch → contact_admin, nothing written', async () => {
    mockDb({ existing: { ...REC, FirstName: 'Someone' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'contact_admin' })
    expect(pool.getConnection).not.toHaveBeenCalled()
  })
  it('paid past the family date (or lifetime) → contact_admin, so no one is shortened', async () => {
    mockDb({ existing: { ...REC, Expiration: '2126-03-31' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'contact_admin' })
  })
  it('in another family → other_family; already here → already_in_family', async () => {
    mockDb({ existing: { ...REC, FamilyID: 'B001' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'other_family' })
    mockDb({ existing: { ...REC, FamilyID: 'B087' } })
    expect(await addFamilyMember('A0639', INPUT)).toEqual({ ok: false, code: 'already_in_family' })
  })
})

describe('getMyFamily + helpers', () => {
  it('lists the family and marks the caller', async () => {
    mockDb({ family: 2 })
    const f = await getMyFamily('A0639')
    expect(f).toMatchObject({ canAdd: true, reason: null, familyId: 'B087', expiration: '2027-03-31' })
    expect(f.members.map(m => m.isMe)).toEqual([true, false])
  })
  it('individuals get nothing back', async () => {
    mockDb({ adder: { ...ADDER, Type: 'Individual' } })
    expect(await getMyFamily('A0639')).toMatchObject({ canAdd: false, reason: 'not_family', members: [] })
  })
  it('namesMatch ignores case/spacing, needs both names', () => {
    expect(namesMatch({ firstName: ' jason ', lastName: 'wang' }, { FirstName: 'Jason', LastName: 'Wang' })).toBe(true)
    expect(namesMatch({ firstName: 'Jason', lastName: 'Wang' }, { FirstName: 'Jason', LastName: null })).toBe(false)
  })
  it('validateAddFamily trims, lowercases email, checks district values', () => {
    const v = validateAddFamily({ firstName: ' Jason ', lastName: 'Wang', email: ' Jasonwang979@Gmail.com ', district: 'Queens' })
    expect(v.errors).toEqual({})
    expect(v.value.email).toBe('jasonwang979@gmail.com')
    expect(validateAddFamily({ firstName: '', lastName: 'W', email: 'nope', district: 'Mars' }).errors)
      .toEqual({ firstName: 'required', email: 'invalid', district: 'invalid' })
  })
})
