/**
 * Gala money paths:
 *  - fulfillGalaOrder: books exactly one order per Stripe session, splits the
 *    charge into 'Gala Ticket' + 'Donation' payments rows, refuses foreign
 *    sessions and wrong amounts.
 *  - beginCheckout: capacity is enforced under the event lock.
 */

jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))

import { fulfillGalaOrder } from '@/lib/db/gala/fulfill'
import { assertTestEvent, completeTestOrder } from '@/lib/db/gala/test-run'
import { beginCheckout } from '@/lib/db/gala/checkout'
import { GalaError, type GalaEventRow } from '@/lib/db/gala/types'
import { pool } from '@/lib/db/connection'

function conn(orderRow: Record<string, unknown> | null) {
  const execute = jest.fn(async (sql: string) => {
    if (/FROM gala_orders o JOIN gala_events/.test(sql)) return [orderRow ? [orderRow] : []]
    return [{ affectedRows: 1 }]
  })
  return { execute } as any
}

const ORDER = {
  order_id: 'GALA-AAAA2222', status: 'checkout', stripe_session_id: 'cs_1', owner_member_id: null,
  registrant_member_id: 'A0001', ticket_total: '190.00', total: '240.00', donation_amount: '50.00', slug: 'gala-2027',
}
const INPUT = { orderId: 'GALA-AAAA2222', sessionId: 'cs_1', paymentIntentId: 'pi_1', amountCents: 24000 }

describe('fulfillGalaOrder', () => {
  it('splits ticket and donation into two payments rows and marks the order paid', async () => {
    const c = conn(ORDER)
    expect(await fulfillGalaOrder(c, INPUT)).toEqual({ ok: true, orderId: 'GALA-AAAA2222', alreadyPaid: false })
    const inserts = c.execute.mock.calls.filter(([sql]: [string]) => /INSERT INTO payments/.test(sql))
    expect(inserts).toHaveLength(2)
    expect(inserts[0][1]).toEqual(['A0001', 'pi_1', 'Gala Ticket', 190, expect.stringContaining('GALA-AAAA2222')])
    expect(inserts[1][0]).toMatch(/'Donation'/)
    expect(inserts[1][1].slice(0, 3)).toEqual(['A0001', 'pi_1', 50])
    expect(c.execute.mock.calls.some(([sql]: [string]) => /SET status = 'paid'/.test(sql))).toBe(true)
  })

  it('writes no donation row when there is no extra contribution', async () => {
    const c = conn({ ...ORDER, total: '190.00', donation_amount: '0.00' })
    await fulfillGalaOrder(c, { ...INPUT, amountCents: 19000 })
    expect(c.execute.mock.calls.filter(([sql]: [string]) => /INSERT INTO payments/.test(sql))).toHaveLength(1)
  })

  it.each([
    ['order_not_found',  null,                                  INPUT],
    ['session_mismatch', ORDER,                                 { ...INPUT, sessionId: 'cs_other' }],
    ['amount_mismatch',  ORDER,                                 { ...INPUT, amountCents: 23999 }],
  ])('refuses %s without writing anything', async (reason, row, input) => {
    const c = conn(row as any)
    expect(await fulfillGalaOrder(c, input)).toEqual({ ok: false, reason })
    expect(c.execute).toHaveBeenCalledTimes(1) // only the SELECT … FOR UPDATE
  })

  it('refuses real money against a TEST-RUN event', async () => {
    const c = conn({ ...ORDER, is_test: 1 })
    expect(await fulfillGalaOrder(c, INPUT)).toEqual({ ok: false, reason: 'test_event' })
    expect(c.execute).toHaveBeenCalledTimes(1)
  })

  it('is a no-op for an order that is already paid', async () => {
    const c = conn({ ...ORDER, status: 'paid' })
    expect(await fulfillGalaOrder(c, INPUT)).toEqual({ ok: true, orderId: 'GALA-AAAA2222', alreadyPaid: true })
    expect(c.execute).toHaveBeenCalledTimes(1)
  })
})

describe('beginCheckout capacity', () => {
  const EV: GalaEventRow = {
    id: 1, slug: 'gala-2027', titleEn: 'Gala', titleZh: null, eventDate: '2999-02-13', startTime: null, endTime: null, venueName: null, venueAddress: null, highlightsUrl: null,
    closesAt: '2999-01-16T04:59:59Z', capacity: 250, memberPrice: 60, nonmemberPrice: 70, youthPrice: 30, maxGuests: 6, status: 'open', isTest: false, cancelDeadline: null,
  }

  it('throws code=full and rolls back when the hold would exceed capacity', async () => {
    const draft = {
      order_id: 'GALA-B', event_id: 1, parent_order_id: null, owner_member_id: 'A0001', status: 'draft',
      first_name: 'Wei', last_name: 'Chen', email: 'w@example.com', donation_amount: '0',
    }
    ;(pool.execute as jest.Mock).mockImplementation(async (sql: string) => {
      if (/FROM gala_orders/.test(sql)) return [[draft]]
      if (/FROM gala_attendees WHERE order_id/.test(sql)) {
        return [[1, 2, 3].map(p => ({ position: p, is_registrant: p === 1 ? 1 : 0, first_name: `Guest${p}`, last_name: 'Y',
                                     member_id: null, price_type: 'nonmember', price: '70' }))]
      }
      return [[]]
    })
    const c = {
      beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn(),
      execute: jest.fn(async (sql: string) => (/COUNT\(\*\)/.test(sql) ? [[{ n: 248 }]] : [[]])),
    }
    ;(pool.getConnection as jest.Mock).mockResolvedValue(c)

    const err = await beginCheckout(EV, { memberId: 'A0001', token: null }).catch(e => e)
    expect(err).toBeInstanceOf(GalaError)
    expect(err.code).toBe('full')
    expect(err.message).toMatch(/2 seat/)
    expect(c.execute.mock.calls[0][0]).toMatch(/FOR UPDATE/)       // event row locked first
    expect(c.rollback).toHaveBeenCalled()
    expect(c.commit).not.toHaveBeenCalled()
  })
})

describe('test runs', () => {
  const REAL: GalaEventRow = {
    id: 1, slug: 'gala-2027', titleEn: 'Gala', titleZh: null, eventDate: '2999-02-13', startTime: null, endTime: null, venueName: null, venueAddress: null, highlightsUrl: null,
    closesAt: '2999-01-16T04:59:59Z', capacity: 250, memberPrice: 60, nonmemberPrice: 70, youthPrice: 30, maxGuests: 6,
    status: 'open', isTest: false, cancelDeadline: null,
  }
  const TEST: GalaEventRow = { ...REAL, id: 2, slug: 'gala-2027-test', isTest: true }

  it('the simulated-payment path refuses a real event before touching the DB', async () => {
    ;(pool.execute as jest.Mock).mockClear()
    await expect(completeTestOrder(REAL, 'GALA-X')).rejects.toMatchObject({ status: 404, code: 'not_test' })
    expect(() => assertTestEvent(REAL)).toThrow(GalaError)
    expect(pool.execute).not.toHaveBeenCalled()
  })

  it('marks a test order paid with no payments rows, re-checking is_test in SQL', async () => {
    ;(pool.execute as jest.Mock).mockReset().mockResolvedValue([{ affectedRows: 1 }])
    expect(await completeTestOrder(TEST, 'GALA-X')).toBe(true)
    const calls = (pool.execute as jest.Mock).mock.calls
    // 1) mark paid (is_test re-checked in SQL)  2) apply an edit's removals, if any
    expect(calls).toHaveLength(2)
    expect(calls[0][0]).toMatch(/e\.is_test = 1/)
    expect(calls[1][0]).toMatch(/JOIN gala_order_removals/)
    for (const [sql] of calls) expect(sql).not.toMatch(/payments|gmail_transactions/)
    expect(calls[0][1]).toEqual(['TEST-NO-PAYMENT', 'GALA-X'])
  })
})

describe('GalaError', () => {
  it('carries both languages', () => {
    const e = new GalaError(409, { en: 'Registration is closed.', zh: '报名已截止。' }, 'closed')
    expect(e.message).toBe('Registration is closed.')
    expect(e.zh).toBe('报名已截止。')
  })
})
