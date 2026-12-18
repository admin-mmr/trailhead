/**
 * ⚠️ Refunds are OFF since 12-07 (GALA_REFUNDS_ENABLED = false): a paid
 * registration can't be cancelled at all. The first block pins that; the rest
 * keep the dormant refund code tested with the flag switched on, in case it
 * comes back.
 *
 * Gala cancellations (decided 12-04):
 *  - refund = tickets − $5, once per cancellation, never below zero; the
 *    extra contribution is never refunded
 *  - the fee is split so no order is refunded more than it paid for those tickets
 *  - only until the cancel deadline; only attending guests of THIS registration
 *  - a retry never refunds twice when Stripe already holds the refund
 */

const mockFlags = { refunds: true }
jest.mock('@/lib/gala-refunds-shared', () => {
  const actual = jest.requireActual('@/lib/gala-refunds-shared')
  return { ...actual, get GALA_REFUNDS_ENABLED() { return mockFlags.refunds } }
})
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/db/gala/cart-read', () => ({ findRegistration: jest.fn() }))
jest.mock('@/lib/telemetry', () => ({ trackException: jest.fn() }))
const refundsCreate = jest.fn()
const refundsList = jest.fn()
jest.mock('@/lib/stripe', () => ({ getStripe: () => ({ refunds: { create: refundsCreate, list: refundsList } }) }))

import { allocateRefund, refundFor } from '@/lib/gala-shared'
import { cancelRegistration } from '@/lib/db/gala/cancel'
import { canCancelNow } from '@/lib/db/gala/event'
import { findRegistration } from '@/lib/db/gala/cart-read'
import { GalaError, type GalaEventRow } from '@/lib/db/gala/types'
import { retryRefund } from '@/lib/gala/refunds'
import { pool } from '@/lib/db/connection'

const EV: GalaEventRow = {
  id: 1, slug: 'gala-2027', titleEn: 'Gala', titleZh: null, eventDate: '2999-02-13', startTime: null, endTime: null,
  venueName: null, venueAddress: null, highlightsUrl: null, closesAt: '2999-01-16T04:59:59Z', capacity: 250,
  memberPrice: 60, nonmemberPrice: 70, youthPrice: 30, maxGuests: 6, status: 'open', isTest: false,
  cancelDeadline: '2999-02-01T04:59:59Z',
}
const ROOT = { orderId: 'GALA-ROOT2222', status: 'paid' }
const CALLER = { memberId: 'A0001', token: null }

// Registrant + guest on the root order (pi_root), one guest on a top-up (pi_top).
const ACTIVE = [
  { order_id: 'GALA-ROOT2222', position: 0, is_registrant: 1, price: '60.00', first_name: 'Wei', last_name: 'Chen', payment_intent_id: 'pi_root' },
  { order_id: 'GALA-ROOT2222', position: 1, is_registrant: 0, price: '70.00', first_name: 'Sam', last_name: 'Guest', payment_intent_id: 'pi_root' },
  { order_id: 'GALA-TOPU2222', position: 0, is_registrant: 0, price: '60.00', first_name: 'Mei', last_name: 'Chen', payment_intent_id: 'pi_top' },
]

function mockConn() {
  let id = 100
  const execute = jest.fn(async (sql: string, _params?: unknown[]) => {
    if (/FROM gala_attendees a JOIN gala_orders o/.test(sql)) return [ACTIVE]
    if (/SELECT DATE_FORMAT\(UTC_TIMESTAMP/.test(sql)) return [[{ at: '2026-12-04 12:00:00' }]]
    if (/INSERT INTO gala_refunds/.test(sql)) return [{ insertId: ++id }]
    return [{ affectedRows: 1 }]
  })
  const c = { execute, beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn() }
  ;(pool.getConnection as jest.Mock).mockResolvedValue(c)
  return c
}
const refundInserts = (c: ReturnType<typeof mockConn>) =>
  c.execute.mock.calls.filter(([sql]) => /INSERT INTO gala_refunds/.test(sql)).map(([, p]) => p as unknown[])

beforeEach(() => {
  jest.clearAllMocks()
  mockFlags.refunds = true
  ;(findRegistration as jest.Mock).mockResolvedValue({ root: ROOT, openCart: null, paidOrders: [], expired: false })
})

describe('refunds off (decided 12-07)', () => {
  beforeEach(() => { mockFlags.refunds = false })

  it('refuses every cancellation with no_refunds before touching the DB', async () => {
    for (const req of [{ all: true as const }, { attendees: [{ orderId: 'GALA-ROOT2222', position: 1 }] }]) {
      await expect(cancelRegistration(EV, CALLER, req)).rejects.toMatchObject({ status: 403, code: 'no_refunds' })
    }
    expect(findRegistration).not.toHaveBeenCalled()
    expect(pool.getConnection).not.toHaveBeenCalled()
  })

  it('canCancelNow is false even with a future deadline', () => {
    expect(canCancelNow(EV, new Date('2026-12-07T12:00:00Z'))).toBe(false)
  })
})

describe('refund math', () => {
  it('is tickets minus a flat $5, never negative', () => {
    expect(refundFor(70)).toEqual({ gross: 70, fee: 5, refund: 65 })
    expect(refundFor(190)).toEqual({ gross: 190, fee: 5, refund: 185 })
    expect(refundFor(3)).toEqual({ gross: 3, fee: 3, refund: 0 })
    expect(refundFor(0)).toEqual({ gross: 0, fee: 0, refund: 0 })
  })

  it('takes the fee once, from the largest order, and never over-refunds an order', () => {
    expect(allocateRefund([{ orderId: 'a', gross: 60 }, { orderId: 'b', gross: 130 }])).toEqual([
      { orderId: 'a', gross: 60, fee: 0, amount: 60 },
      { orderId: 'b', gross: 130, fee: 5, amount: 125 },
    ])
    expect(allocateRefund([{ orderId: 'a', gross: 3 }, { orderId: 'b', gross: 2.5 }])).toEqual([
      { orderId: 'a', gross: 3, fee: 3, amount: 0 },
      { orderId: 'b', gross: 2.5, fee: 2, amount: 0.5 },
    ])
  })
})

describe('canCancelNow', () => {
  const now = new Date('2026-12-04T12:00:00Z')
  it('is off without a deadline, and after it', () => {
    expect(canCancelNow({ ...EV, cancelDeadline: null }, now)).toBe(false)
    expect(canCancelNow({ ...EV, cancelDeadline: '2026-12-01T00:00:00Z' }, now)).toBe(false)
    expect(canCancelNow(EV, now)).toBe(true)
  })
  it('is off after the event day even if the deadline is later', () => {
    expect(canCancelNow({ ...EV, eventDate: '2026-12-03' }, now)).toBe(false)
  })
})

describe('cancelRegistration', () => {
  it('refuses when cancellations are off, before touching the DB', async () => {
    await expect(cancelRegistration({ ...EV, cancelDeadline: null }, CALLER, { all: true }))
      .rejects.toMatchObject({ code: 'cancel_closed' })
    expect(pool.getConnection).not.toHaveBeenCalled()
  })

  it('refuses a caller with no paid registration', async () => {
    ;(findRegistration as jest.Mock).mockResolvedValue({ root: { ...ROOT, status: 'draft' }, openCart: null, paidOrders: [], expired: false })
    await expect(cancelRegistration(EV, CALLER, { all: true })).rejects.toMatchObject({ code: 'not_registered' })
  })

  it('removes guests across two paid orders: one refund per card payment, $5 taken once', async () => {
    const c = mockConn()
    const out = await cancelRegistration(EV, CALLER, { attendees: [
      { orderId: 'GALA-ROOT2222', position: 1 }, { orderId: 'GALA-TOPU2222', position: 0 },
    ] })
    expect(out).toMatchObject({ all: false, people: 2, gross: 130, fee: 5, refund: 125, status: 'pending', pendingRefundIds: [101, 102] })
    const rows = refundInserts(c)
    // [event, root, order, intent, kind, people, gross, fee, amount, status, by, at]
    expect(rows.map(r => [r[2], r[3], r[6], r[7], r[8], r[9]])).toEqual([
      ['GALA-ROOT2222', 'pi_root', 70, 5, 65, 'pending'],
      ['GALA-TOPU2222', 'pi_top', 60, 0, 60, 'pending'],
    ])
    expect(c.execute.mock.calls.filter(([sql]) => /SET cancelled_at/.test(sql))).toHaveLength(2)
    expect(c.execute.mock.calls.some(([sql]) => /SET status = 'cancelled'/.test(sql))).toBe(false)
    expect(c.commit).toHaveBeenCalled()
  })

  it.each([
    ['the registrant (cancel all instead)', [{ orderId: 'GALA-ROOT2222', position: 0 }]],
    ['someone on another registration',    [{ orderId: 'GALA-OTHR2222', position: 1 }]],
  ])('refuses to remove %s and writes nothing', async (_label, attendees) => {
    const c = mockConn()
    await expect(cancelRegistration(EV, CALLER, { attendees })).rejects.toMatchObject({ code: 'bad_selection' })
    expect(c.rollback).toHaveBeenCalled()
    expect(c.commit).not.toHaveBeenCalled()
    expect(refundInserts(c)).toHaveLength(0)
  })

  it('cancel all: everyone, every order of the registration marked cancelled', async () => {
    const c = mockConn()
    const out = await cancelRegistration(EV, CALLER, { all: true })
    expect(out).toMatchObject({ all: true, people: 3, gross: 190, fee: 5, refund: 185 })
    expect(out.names).toEqual(['Wei Chen', 'Sam Guest', 'Mei Chen'])
    expect(c.execute.mock.calls.some(([sql]) => /SET status = 'cancelled'/.test(sql))).toBe(true)
    expect(refundInserts(c).map(r => r[4])).toEqual(['cancel_all', 'cancel_all'])
  })

  it('a test-run event simulates the refund — nothing is queued for Stripe', async () => {
    mockConn()
    const out = await cancelRegistration({ ...EV, isTest: true }, CALLER, { all: true })
    expect(out.status).toBe('simulated')
    expect(out.pendingRefundIds).toEqual([])
  })

  it('refuses while a top-up payment page is open', async () => {
    ;(findRegistration as jest.Mock).mockResolvedValue({ root: ROOT, openCart: { status: 'checkout' }, paidOrders: [], expired: false })
    await expect(cancelRegistration(EV, CALLER, { all: true })).rejects.toMatchObject({ code: 'in_checkout' })
  })
})

describe('retryRefund', () => {
  const ROW = {
    id: 7, event_id: 1, root_order_id: 'GALA-ROOT2222', order_id: 'GALA-ROOT2222', payment_intent_id: 'pi_root',
    kind: 'remove_guests', people: 1, gross: '70.00', fee: '5.00', amount: '65.00', status: 'failed',
    stripe_refund_id: null, error: 'timeout', requested_by: 'member:A0001', created_at: '2026-12-04T12:00:00Z',
  }
  function mockPool() {
    ;(pool.execute as jest.Mock).mockImplementation(async (sql: string) => {
      if (/FROM gala_refunds WHERE id/.test(sql)) return [[ROW]]
      return [{ affectedRows: 1 }]
    })
  }

  it('does not refund again when Stripe already made the earlier refund', async () => {
    mockPool()
    refundsList.mockResolvedValue({ data: [{ id: 're_earlier', status: 'succeeded', metadata: { galaRefundId: '7' } }] })
    await retryRefund(7, 1)
    expect(refundsCreate).not.toHaveBeenCalled()
    const mark = (pool.execute as jest.Mock).mock.calls.find(([sql]) => /UPDATE gala_refunds SET status = \?/.test(sql))
    expect(mark[1].slice(0, 2)).toEqual(['succeeded', 're_earlier'])
  })

  it('creates the refund for the exact amount with a fresh idempotency key', async () => {
    mockPool()
    refundsList.mockResolvedValue({ data: [] })
    refundsCreate.mockResolvedValue({ id: 're_new' })
    await retryRefund(7, 1)
    expect(refundsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ payment_intent: 'pi_root', amount: 6500 }),
      { idempotencyKey: expect.stringMatching(/^gala-refund-7-retry-/) })
  })

  it('refuses a refund from another event', async () => {
    mockPool()
    await expect(retryRefund(7, 2)).rejects.toBeInstanceOf(GalaError)
  })
})
