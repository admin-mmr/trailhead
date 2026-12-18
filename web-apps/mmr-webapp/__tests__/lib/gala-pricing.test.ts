/**
 * Gala pricing + member checks + request validation.
 * The price shown on the page, the checkout total and the webhook's expected
 * amount all come from cartTotals(), so it must be exact to the cent.
 */

jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/auth/session', () => ({ getSession: jest.fn() }))
jest.mock('next/server', () => ({ NextResponse: { json: jest.fn((body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body })) } }))

import { cartTotals, priceFor, toCents } from '@/lib/gala-shared'
import { checkMembers, normalizeMemberId } from '@/lib/db/gala/members'
import { repriceAttendees } from '@/lib/db/gala/checkout'
import type { GalaAttendeeRow, GalaEventRow } from '@/lib/db/gala/types'
import { teamFromDistrict, GALA_TEAMS } from '@/lib/gala-shared'
import { DISTRICTS } from '@/lib/districts'
import { CartSchema, getCaller, withGala } from '@/lib/gala/route-helpers'
import { GalaError } from '@/lib/db/gala/types'
import { pool } from '@/lib/db/connection'
import { getSession } from '@/lib/auth/session'
import { getRequiredTier } from '@/lib/access'

const prices = { member: 60, nonmember: 70, youth: 30 }

describe('priceFor / cartTotals', () => {
  it('only a verified member gets the member price', () => {
    expect(priceFor('member', prices)).toEqual({ priceType: 'member', price: 60 })
    for (const c of ['nonmember', 'unverified', 'inactive'] as const) {
      expect(priceFor(c, prices)).toEqual({ priceType: 'nonmember', price: 70 })
    }
  })

  it('sums tickets and donation exactly, in cents', () => {
    const t = cartTotals([priceFor('member', prices), priceFor('member', prices), priceFor('unverified', prices)], 25.1)
    expect(t).toEqual({ memberCount: 2, nonmemberCount: 1, youthCount: 0, ticketTotal: 190, total: 215.1 })
    expect(toCents(t.total)).toBe(21510)
  })

  it('a youth (5–17) pays the youth price, member or not', () => {
    for (const c of ['member', 'nonmember', 'unverified', 'inactive'] as const) {
      expect(priceFor(c, prices, 'youth')).toEqual({ priceType: 'youth', price: 30 })
    }
    expect(priceFor('member', prices, 'adult')).toEqual({ priceType: 'member', price: 60 })
    const t = cartTotals([priceFor('member', prices), priceFor('nonmember', prices, 'youth')], 0)
    expect(t).toEqual({ memberCount: 1, nonmemberCount: 0, youthCount: 1, ticketTotal: 90, total: 90 })
  })

  it('the cart API accepts adult/youth ages but never under5 (no ticket)', () => {
    const base = { firstName: 'W', lastName: 'C', email: 'w@example.com', donation: 0 }
    const guest = { firstName: 'M', lastName: 'C' }
    expect(CartSchema.safeParse({ ...base, guests: [{ ...guest, ageGroup: 'youth' }] }).success).toBe(true)
    expect(CartSchema.safeParse({ ...base, guests: [guest] }).success).toBe(true)
    expect(CartSchema.safeParse({ ...base, guests: [{ ...guest, ageGroup: 'under5' }] }).success).toBe(false)
  })

  it('ignores a negative donation', () => {
    expect(cartTotals([priceFor('member', prices)], -5).total).toBe(60)
  })
})

describe('repriceAttendees (checkout)', () => {
  it('keeps a youth ticket youth, and re-checks adults against current status', async () => {
    ;(pool.execute as jest.Mock).mockReset().mockResolvedValueOnce([[{ MemberID: 'A0001' }]])
    const ev = { memberPrice: 60, nonmemberPrice: 70, youthPrice: 30 } as GalaEventRow
    const base = { isRegistrant: false, firstName: 'X', lastName: 'Y', email: null }
    const out = await repriceAttendees(ev, [
      { ...base, position: 1, memberId: 'A0001', priceType: 'member', price: 60 },
      { ...base, position: 2, memberId: 'A0002', priceType: 'member', price: 60 },   // lapsed since saving
      { ...base, position: 3, memberId: 'A0001', priceType: 'youth',  price: 30 },
    ] as GalaAttendeeRow[])
    expect(out.map(a => [a.priceType, a.price])).toEqual([['member', 60], ['nonmember', 70], ['youth', 30]])
  })
})

describe('checkMembers', () => {
  const execute = pool.execute as jest.Mock
  beforeEach(() => execute.mockReset())

  it('classifies member / unverified / inactive / nonmember with one query', async () => {
    execute.mockResolvedValueOnce([[
      { MemberID: 'A0001', LastName: 'Chen',  Status: 'active' },
      { MemberID: 'A0002', LastName: 'Wang',  Status: 'inactive' },
      { MemberID: 'A0003', LastName: 'Li',    Status: 'lifetime' },
    ]])
    const r = await checkMembers([
      { memberId: ' a0001 ', lastName: 'CHEN' },   // case/space-insensitive
      { memberId: 'A0001', lastName: 'Zhang' },    // wrong last name
      { memberId: 'A0002', lastName: 'Wang' },     // lapsed
      { memberId: 'A0003', lastName: 'li' },       // lifetime counts as member
      { memberId: '', lastName: 'Guest' },         // no ID
      { memberId: 'A9999', lastName: 'Nobody' },   // unknown ID
    ])
    expect(r.map(x => x.check)).toEqual(['member', 'unverified', 'inactive', 'member', 'nonmember', 'unverified'])
    expect(r[0].memberId).toBe('A0001')
    expect(r[1].memberId).toBeNull()              // a failed check never stores the ID
    expect(r[1].team).toBeUndefined()             // …nor reveals the member's team
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute.mock.calls[0][0]).not.toMatch(/LOWER|TRIM/) // keep the index
  })

  it('skips the query when nobody gave an ID', async () => {
    const r = await checkMembers([{ memberId: null, lastName: 'X' }])
    expect(r[0].check).toBe('nonmember')
    expect(execute).not.toHaveBeenCalled()
  })
})

describe('teamFromDistrict (Team = District)', () => {
  it('maps every District value in prod onto a Team choice', () => {
    // 12-08 prod: SELECT DISTINCT District FROM members (active + lifetime)
    expect(teamFromDistrict('Manhattan')).toBe('manhattan')
    expect(teamFromDistrict('Long Island')).toBe('long_island')
    expect(teamFromDistrict('Queens')).toBe('queens')
    expect(teamFromDistrict('Great Neck')).toBe('great_neck')
    expect(teamFromDistrict('Brooklyn')).toBe('brooklyn')
    expect(teamFromDistrict('New Jersey (excl. JC)')).toBe('new_jersey')
    expect(teamFromDistrict('New Jersey')).toBe('new_jersey')
    expect(teamFromDistrict('Jersey City')).toBe('jersey_city')
    expect(teamFromDistrict('Westchester')).toBe('westchester')
    expect(teamFromDistrict('Connecticut')).toBe('connecticut')
    expect(teamFromDistrict('Other')).toBe('other')
  })

  it('every District a member can pick (lib/districts.ts) has a Team', () => {
    for (const d of DISTRICTS) expect(teamFromDistrict(d.value)).not.toBe('')
  })

  it('leaves the field blank for a missing or unknown district', () => {
    for (const d of [null, undefined, '', '  ', 'Staten Island']) expect(teamFromDistrict(d)).toBe('')
  })

  it('is case/space-insensitive and every Team label maps to itself', () => {
    expect(teamFromDistrict('  long island ')).toBe('long_island')
    for (const t of GALA_TEAMS) expect(teamFromDistrict(t.en)).toBe(t.value)
  })
})

describe('normalizeMemberId', () => {
  it('fixes letter-for-digit look-alikes typed on a phone, but not the leading letter', () => {
    expect(normalizeMemberId(' a066o ')).toBe('A0660')
    expect(normalizeMemberId('AO12l')).toBe('A0121')
    expect(normalizeMemberId('A0123')).toBe('A0123')
    expect(normalizeMemberId('  ')).toBeNull()
  })
})

describe('CartSchema', () => {
  const base = { firstName: 'Wei', lastName: 'Chen', email: 'w@example.com', guests: [], donation: 0 }
  it('accepts a minimal cart', () => expect(CartSchema.safeParse(base).success).toBe(true))
  it('rejects negative, sub-cent and oversized donations', () => {
    for (const donation of [-1, 10.005, 10001]) {
      expect(CartSchema.safeParse({ ...base, donation }).success).toBe(false)
    }
  })
  it('rejects an unknown team and a guest without a name', () => {
    expect(CartSchema.safeParse({ ...base, team: 'mars' }).success).toBe(false)
    expect(CartSchema.safeParse({ ...base, guests: [{ firstName: '', lastName: 'X' }] }).success).toBe(false)
  })
})

describe('getCaller', () => {
  const req = (token?: string) => ({ headers: { get: () => token ?? null } }) as unknown as Request
  const session = getSession as jest.Mock

  it('prefers the session over any token', async () => {
    session.mockResolvedValueOnce({ memberId: 'A0001' })
    expect(await getCaller(req('x'.repeat(43)))).toEqual({ memberId: 'A0001', token: null })
  })
  it('accepts only a well-formed token', async () => {
    session.mockResolvedValue(null)
    expect((await getCaller(req('a'.repeat(43)))).token).toBe('a'.repeat(43))
    expect((await getCaller(req('short'))).token).toBeNull()
    expect((await getCaller(req("a'; DROP TABLE x;--".padEnd(43, 'a')))).token).toBeNull()
  })
})

describe('access', () => {
  it('gala page and API are public (non-members register too)', () => {
    expect(getRequiredTier('/gala/gala-2027')).toBe('public')
    expect(getRequiredTier('/api/gala/gala-2027/cart')).toBe('public')
  })
})

describe('withGala', () => {
  it('returns the error in both languages plus its code', async () => {
    const handler = withGala(async () => { throw new GalaError(409, { en: 'Only 2 seat(s) left.', zh: '名额不足，仅剩 2 个。' }, 'full') })
    const res = (await handler()) as unknown as { status: number; body: Record<string, unknown> }
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ ok: false, error: 'Only 2 seat(s) left.', errorZh: '名额不足，仅剩 2 个。', code: 'full' })
  })
})
