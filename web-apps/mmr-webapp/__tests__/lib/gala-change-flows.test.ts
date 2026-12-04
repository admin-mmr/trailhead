/**
 * Editing a PAID gala registration — the server flows, with a mocked DB.
 *   saveCart      stores the removals and enforces the rules
 *   settleChange  even swap / refund: applied at once in one transaction
 *   beginCheckout pay-the-difference: card total is the difference, not the full price
 *   fulfill       the webhook books the difference and only THEN removes guests
 *   Stripe        one "difference" line item (no negative lines)
 *   findRegistration  a member sees a registration they made while signed out
 * Prices: member $60, non-member $70. A0001 is an active member.
 */

jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/db/gala/cart-read', () => ({
  ...jest.requireActual('@/lib/db/gala/cart-read'),
  findRegistration: jest.fn(), getAttendees: jest.fn(), getOrder: jest.fn(), countPaidGuests: jest.fn(),
}))
jest.mock('@/lib/db/gala/members', () => ({
  ...jest.requireActual('@/lib/db/gala/members'),
  checkMembers: jest.fn(), getSessionMemberProfile: jest.fn(),
}))
const sessionsCreate = jest.fn()
jest.mock('@/lib/stripe', () => ({ getStripe: () => ({ checkout: { sessions: { create: sessionsCreate } } }) }))

import { pool } from '@/lib/db/connection'
import { countPaidGuests, findRegistration, getAttendees, getOrder } from '@/lib/db/gala/cart-read'
import { checkMembers } from '@/lib/db/gala/members'
import { saveCart } from '@/lib/db/gala/cart-write'
import { settleChange } from '@/lib/db/gala/change'
import { beginCheckout } from '@/lib/db/gala/checkout'
import { fulfillGalaOrder } from '@/lib/db/gala/fulfill'
import { createGalaCheckoutSession } from '@/lib/gala/stripe'
import type { GalaAttendeeRow, GalaEventRow, GalaOrderRow } from '@/lib/db/gala/types'
import type { CartInput } from '@/lib/gala-shared'

const FUTURE = '2999-01-16T04:59:59Z'
const PAST = '2000-01-01T00:00:00Z'
const EV: GalaEventRow = {
  id: 1, slug: 'gala-2027', titleEn: 'Gala', titleZh: null, eventDate: '2999-02-13', startTime: null, endTime: null,
  venueName: null, venueAddress: null, highlightsUrl: null, closesAt: FUTURE, capacity: 250,
  memberPrice: 60, nonmemberPrice: 70, maxGuests: 6, status: 'open', isTest: false, cancelDeadline: FUTURE,
}
const CALLER = { memberId: null, token: 'x'.repeat(43) }

function order(o: Partial<GalaOrderRow>): GalaOrderRow {
  return {
    orderId: 'GALA-EDIT2222', eventId: 1, parentOrderId: 'GALA-ROOT2222', ownerMemberId: null, status: 'draft',
    firstName: 'Wei', lastName: 'Chen', email: 'wei@example.com', wechatId: null, team: null, donation: 0,
    ticketTotal: null, creditAmount: 0, total: null, stripeSessionId: null, checkoutExpiresAt: null, paidAt: null,
    createdAt: '2026-12-04T00:00:00Z', ...o,
  }
}
const ROOT = order({ orderId: 'GALA-ROOT2222', parentOrderId: null, status: 'paid' })
const EDIT = order({})

// People: added guests (on the edit order) and paid guests that can be removed.
const addM = (pos = 1): GalaAttendeeRow => ({ position: pos, isRegistrant: false, firstName: `Mem${pos}`, lastName: 'Add', email: null, memberId: `A000${pos}`, priceType: 'member', price: 60 })
const addN = (pos = 1): GalaAttendeeRow => ({ position: pos, isRegistrant: false, firstName: `Non${pos}`, lastName: 'Add', email: null, memberId: null, priceType: 'nonmember', price: 70 })
let nextId = 500
const paidM = (orderId = 'GALA-ROOT2222', pos = 2) => ({ id: ++nextId, order_id: orderId, position: pos, is_registrant: 0, price: '60.00', first_name: `PaidM${pos}`, last_name: 'Guest', payment_intent_id: orderId === 'GALA-ROOT2222' ? 'pi_root' : 'pi_top' })
const paidN = (orderId = 'GALA-ROOT2222', pos = 3) => ({ ...paidM(orderId, pos), price: '70.00', first_name: `PaidN${pos}` })

let REMOVALS: ReturnType<typeof paidM>[] = []   // rows behind gala_order_removals (still attending)
let PAID_GUESTS: ReturnType<typeof paidM>[] = [] // the registration's attending guests (resolveRemovals)
let TAKEN = 10

function router(sql: string): unknown[] {
  if (/FROM members/.test(sql)) return [[1, 2, 3, 4].map(i => ({ MemberID: `A000${i}` }))]
  if (/FROM gala_order_removals r/.test(sql)) return [REMOVALS]
  if (/a\.is_registrant = 0/.test(sql)) return [PAID_GUESTS]
  if (/COUNT\(\*\) AS n/.test(sql)) return [[{ n: TAKEN }]]
  if (/SELECT DISTINCT a\.first_name/.test(sql)) return [[]]
  if (/DATE_FORMAT\(UTC_TIMESTAMP/.test(sql)) return [[{ at: '2026-12-04 12:00:00' }]]
  if (/INSERT INTO gala_refunds/.test(sql)) return [{ insertId: ++nextId }]
  if (/^\s*SELECT/.test(sql)) return [[]]
  return [{ affectedRows: 1 }]
}

function mockConn() {
  const c = {
    execute: jest.fn(async (sql: string, _p?: unknown[]) => router(sql)),
    beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn(),
  }
  ;(pool.getConnection as jest.Mock).mockResolvedValue(c)
  return c
}
const calls = (c: { execute: jest.Mock }, re: RegExp) => c.execute.mock.calls.filter(([sql]) => re.test(sql))

beforeEach(() => {
  jest.clearAllMocks()
  REMOVALS = []; PAID_GUESTS = []; TAKEN = 10
  ;(pool.execute as jest.Mock).mockImplementation(async (sql: string) => router(sql))
  ;(findRegistration as jest.Mock).mockResolvedValue({ root: ROOT, openCart: EDIT, paidOrders: [ROOT], expired: false })
  ;(getAttendees as jest.Mock).mockResolvedValue([])
  ;(getOrder as jest.Mock).mockResolvedValue(EDIT)
  ;(countPaidGuests as jest.Mock).mockResolvedValue(2)
  ;(checkMembers as jest.Mock).mockImplementation(async (claims: { memberId?: string | null }[]) =>
    claims.map(c => (c.memberId === 'A0001' ? { check: 'member', memberId: 'A0001' } : { check: 'nonmember', memberId: null })))
})

// ── settleChange: even swaps and refunds, applied at once ────────────────────
describe('settleChange (no card payment needed)', () => {
  const statusPaid = (c: ReturnType<typeof mockConn>) => calls(c, /SET status = 'paid'/)[0]?.[1]
  const refundRows = (c: ReturnType<typeof mockConn>) => calls(c, /INSERT INTO gala_refunds/).map(([, p]) => p as unknown[])

  it('5. swap member for member: booked by credit, guest removed, nothing refunded', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addM()])
    REMOVALS = [paidM()]
    const c = mockConn()
    const out = await settleChange(EV, CALLER)
    expect(out).toMatchObject({ kind: 'even', refund: 0, fee: 0, added: ['Mem1 Add'], names: ['PaidM2 Guest'], pendingRefundIds: [] })
    expect(statusPaid(c)).toEqual([60, 60, 'GALA-EDIT2222']) // ticket_total, credit_amount, order — total 0
    expect(calls(c, /SET cancelled_at/)).toHaveLength(1)
    expect(refundRows(c)).toHaveLength(0) // an even swap is not a refund
    expect(c.commit).toHaveBeenCalled()
  })

  it('5. add member, remove non-member: refund $10 − $5 = $5', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addM()])
    REMOVALS = [paidN()]
    const c = mockConn()
    const out = await settleChange(EV, CALLER)
    expect(out).toMatchObject({ kind: 'refund', refund: 5, fee: 5, status: 'pending', creditUsed: 60 })
    // [event, root, order, intent, kind, people, gross, fee, amount, status, …]
    expect(refundRows(c).map(r => r.slice(2, 10))).toEqual([['GALA-ROOT2222', 'pi_root', 'change', 1, 70, 5, 5, 'pending']])
    expect(out.pendingRefundIds).toHaveLength(1)
  })

  it('3. remove a member only: refund $55, the edit is a $0 record', async () => {
    REMOVALS = [paidM()]
    const c = mockConn()
    const out = await settleChange(EV, CALLER)
    expect(out).toMatchObject({ kind: 'refund', refund: 55, fee: 5, added: [] })
    expect(statusPaid(c)).toEqual([0, 0, 'GALA-EDIT2222'])
    expect(refundRows(c).map(r => r.slice(6, 9))).toEqual([[60, 5, 55]])
  })

  it('4. remove a non-member only: refund $65', async () => {
    REMOVALS = [paidN()]
    mockConn()
    expect(await settleChange(EV, CALLER)).toMatchObject({ refund: 65, fee: 5 })
  })

  it('6. remove 3 (m,n,n), add a member: refund $135 in one refund', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addM()])
    REMOVALS = [paidM('GALA-ROOT2222', 2), paidN('GALA-ROOT2222', 3), paidN('GALA-ROOT2222', 4)]
    const c = mockConn()
    const out = await settleChange(EV, CALLER)
    expect(out).toMatchObject({ refund: 135, fee: 5 })
    expect(refundRows(c).map(r => r.slice(5, 9))).toEqual([[3, 200, 5, 135]])
    expect(calls(c, /SET cancelled_at/)).toHaveLength(3)
  })

  it('removals on two card payments + one added: each refunded only from its own payment', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addM()])
    REMOVALS = [paidN('GALA-ROOT2222', 3), paidM('GALA-TOPU2222', 1)]
    const c = mockConn()
    const out = await settleChange(EV, CALLER)
    expect(out.refund).toBe(65) // 130 − 60 − 5
    const rows = refundRows(c).map(r => [r[2], r[3], r[6], r[7], r[8]])
    expect(rows).toEqual([['GALA-ROOT2222', 'pi_root', 70, 5, 5], ['GALA-TOPU2222', 'pi_top', 60, 0, 60]])
  })

  it('a change that needs payment is refused here (it goes through checkout)', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addN()])
    REMOVALS = [paidM()]
    const c = mockConn()
    await expect(settleChange(EV, CALLER)).rejects.toMatchObject({ code: 'needs_payment' })
    expect(statusPaid(c)).toBeUndefined()
    expect(c.rollback).toHaveBeenCalled()
  })

  it('a refund after the cancel deadline is refused and writes nothing', async () => {
    REMOVALS = [paidM()]
    const c = mockConn()
    await expect(settleChange({ ...EV, cancelDeadline: PAST }, CALLER)).rejects.toMatchObject({ code: 'cancel_closed' })
    expect(calls(c, /SET cancelled_at/)).toHaveLength(0)
    expect(c.commit).not.toHaveBeenCalled()
  })

  it('an even swap is still allowed after the cancel deadline (no money moves)', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addN()])
    REMOVALS = [paidN()]
    mockConn()
    await expect(settleChange({ ...EV, cancelDeadline: null }, CALLER)).resolves.toMatchObject({ kind: 'even' })
  })

  it('adding guests after registration closed is refused', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addM()])
    REMOVALS = [paidM()]
    mockConn()
    await expect(settleChange({ ...EV, closesAt: PAST }, CALLER)).rejects.toMatchObject({ code: 'closed' })
  })

  it('a full event accepts an even swap and a 2-for-2 change, never an extra person', async () => {
    TAKEN = 250
    ;(getAttendees as jest.Mock).mockResolvedValue([addM()])
    REMOVALS = [paidM()]
    mockConn()
    await expect(settleChange(EV, CALLER)).resolves.toMatchObject({ kind: 'even' })
    ;(getAttendees as jest.Mock).mockResolvedValue([addM(1), addM(2)])
    REMOVALS = [paidN(), paidN('GALA-ROOT2222', 4)]
    mockConn()
    // 2 in, 2 out at a full event: fits (and refunds the $20 difference − $5)
    await expect(settleChange(EV, CALLER)).resolves.toMatchObject({ kind: 'refund', refund: 15 })
    ;(getAttendees as jest.Mock).mockResolvedValue([addM(1), addM(2)])
    REMOVALS = [paidN(), paidN('GALA-ROOT2222', 4)]
    TAKEN = 251 // over capacity by one already: a net-zero edit still cannot squeeze in
    mockConn()
    await expect(settleChange(EV, CALLER)).rejects.toMatchObject({ code: 'full' })
  })

  it('a removed guest who was cancelled meanwhile is not credited twice', async () => {
    ;(getAttendees as jest.Mock).mockResolvedValue([addM()])
    REMOVALS = [] // the removal row's attendee is no longer attending
    mockConn()
    await expect(settleChange(EV, CALLER)).rejects.toMatchObject({ code: 'needs_payment' })
  })

  it('test-run event: the refund is simulated, nothing queued for Stripe', async () => {
    REMOVALS = [paidN()]
    const c = mockConn()
    const out = await settleChange({ ...EV, isTest: true }, CALLER)
    expect(out).toMatchObject({ status: 'simulated', pendingRefundIds: [] })
    expect(refundRows(c)[0][9]).toBe('simulated')
  })

  it('only a draft edit of a PAID registration can be settled', async () => {
    ;(findRegistration as jest.Mock).mockResolvedValue({ root: { ...ROOT, status: 'draft' }, openCart: ROOT, paidOrders: [], expired: false })
    await expect(settleChange(EV, CALLER)).rejects.toMatchObject({ code: 'no_cart' })
  })
})

// ── beginCheckout: an edit pays only the difference ──────────────────────────
describe('beginCheckout for an edit (pay the difference, no fee)', () => {
  const frozenTotals = (c: ReturnType<typeof mockConn>) => calls(c, /SET status = 'checkout'/)[0][1]

  it.each([
    ['1. add a member',                       [addM()],                     [],                  0,  [60, 0, 60]],
    ['2. add a non-member',                   [addN()],                     [],                  0,  [70, 0, 70]],
    ['5. add non-member, remove member',      [addN()],                     [paidM()],           0,  [70, 60, 10]],
    ['6. add 3 (m,m,n), remove non-member',   [addM(1), addM(2), addN(3)],  [paidN()],           0,  [190, 70, 120]],
    ['6. add 2 non-members, remove a member', [addN(1), addN(2)],           [paidM()],           0,  [140, 60, 80]],
    ['   even swap + $25 contribution',       [addM()],                     [paidM()],           25, [60, 60, 25]],
  ])('%s → ticket_total, credit, card total', async (_l, added, removed, donation, expected) => {
    ;(getAttendees as jest.Mock).mockResolvedValue(added)
    ;(findRegistration as jest.Mock).mockResolvedValue({ root: ROOT, openCart: order({ donation: donation as number }), paidOrders: [ROOT], expired: false })
    REMOVALS = removed as ReturnType<typeof paidM>[]
    const c = mockConn()
    const f = await beginCheckout(EV, CALLER)
    expect(frozenTotals(c).slice(0, 3)).toEqual(expected)
    expect(f.removedCount).toBe((removed as unknown[]).length)
  })

  it.each([
    ['5. even swap',                 [addM()], [paidM()]],
    ['5. add member, remove non-member (refund)', [addM()], [paidN()]],
    ['3. remove only',               [],       [paidM()]],
  ])('%s needs no payment → refused here, settled instead', async (_l, added, removed) => {
    ;(getAttendees as jest.Mock).mockResolvedValue(added)
    REMOVALS = removed as ReturnType<typeof paidM>[]
    mockConn()
    await expect(beginCheckout(EV, CALLER)).rejects.toMatchObject({ code: expect.stringMatching(/no_payment_needed|empty/) })
  })

  it('a full event lets a pay-the-difference swap through (removed seats count)', async () => {
    TAKEN = 250
    ;(getAttendees as jest.Mock).mockResolvedValue([addN()])
    REMOVALS = [paidM()]
    mockConn()
    await expect(beginCheckout(EV, CALLER)).resolves.toBeDefined()
  })

  it('a full event refuses a net extra person', async () => {
    TAKEN = 250
    ;(getAttendees as jest.Mock).mockResolvedValue([addN(1), addM(2)])
    REMOVALS = [paidM()]
    mockConn()
    await expect(beginCheckout(EV, CALLER)).rejects.toMatchObject({ code: 'full' })
  })
})

// ── Webhook: book the difference, then remove ────────────────────────────────
describe('fulfillGalaOrder for an edit', () => {
  function conn(row: Record<string, unknown>) {
    const execute = jest.fn(async (sql: string, _p?: unknown[]) =>
      (/FROM gala_orders o JOIN gala_events/.test(sql) ? [[row]] : [{ affectedRows: 1 }]))
    return { execute } as unknown as Parameters<typeof fulfillGalaOrder>[0] & { execute: jest.Mock }
  }
  const BASE = { order_id: 'GALA-EDIT2222', status: 'checkout', stripe_session_id: 'cs_1', owner_member_id: null,
                 registrant_member_id: null, slug: 'gala-2027', is_test: 0 }

  it('records only the card difference as ticket money, then applies the removals', async () => {
    const c = conn({ ...BASE, ticket_total: '70.00', total: '10.00', donation_amount: '0.00' })
    await fulfillGalaOrder(c, { orderId: 'GALA-EDIT2222', sessionId: 'cs_1', paymentIntentId: 'pi_9', amountCents: 1000 })
    const pay = c.execute.mock.calls.filter(([sql]: [string]) => /INSERT INTO payments/.test(sql))
    expect(pay).toHaveLength(1)
    expect(pay[0][1].slice(1, 4)).toEqual(['pi_9', 'Gala Ticket', 10])
    const order = c.execute.mock.calls.map(([sql]: [string]) => sql)
    const paidAt = order.findIndex((s: string) => /SET status = 'paid'/.test(s))
    const removeAt = order.findIndex((s: string) => /JOIN gala_order_removals/.test(s))
    expect(removeAt).toBeGreaterThan(paidAt)
  })

  it('an even swap paid with a contribution books only the donation', async () => {
    const c = conn({ ...BASE, ticket_total: '60.00', total: '25.00', donation_amount: '25.00' })
    await fulfillGalaOrder(c, { orderId: 'GALA-EDIT2222', sessionId: 'cs_1', paymentIntentId: 'pi_9', amountCents: 2500 })
    const pay = c.execute.mock.calls.filter(([sql]: [string]) => /INSERT INTO payments/.test(sql))
    expect(pay).toHaveLength(1)
    expect(pay[0][0]).toMatch(/'Donation'/)
  })

  it('refuses an amount that is not the frozen difference', async () => {
    const c = conn({ ...BASE, ticket_total: '70.00', total: '10.00', donation_amount: '0.00' })
    expect(await fulfillGalaOrder(c, { orderId: 'GALA-EDIT2222', sessionId: 'cs_1', paymentIntentId: 'pi_9', amountCents: 7000 }))
      .toEqual({ ok: false, reason: 'amount_mismatch' })
    expect(c.execute.mock.calls.some(([sql]: [string]) => /gala_order_removals/.test(sql))).toBe(false)
  })
})

// ── Stripe: the difference is one line item ──────────────────────────────────
describe('Stripe line items', () => {
  beforeEach(() => sessionsCreate.mockResolvedValue({ id: 'cs_1', url: 'https://stripe.test/x' }))
  const items = () => sessionsCreate.mock.calls[0][0].line_items as { quantity: number; price_data: { unit_amount: number; product_data: { name: string } } }[]

  it('an edit charges one "difference" line, plus the contribution', async () => {
    await createGalaCheckoutSession(EV, {
      order: order({ status: 'checkout', total: 35, donation: 25, ticketTotal: 70 }), attendees: [addN()], credit: 60, removedCount: 1,
    }, 'https://site')
    expect(items().map(i => [i.quantity, i.price_data.unit_amount])).toEqual([[1, 1000], [1, 2500]])
    expect(items()[0].price_data.product_data.name).toMatch(/\+1 \/ −1/)
  })

  it('a plain top-up keeps per-ticket lines', async () => {
    await createGalaCheckoutSession(EV, {
      order: order({ status: 'checkout', total: 130, ticketTotal: 130 }), attendees: [addM(1), addN(2)], credit: 0, removedCount: 0,
    }, 'https://site')
    expect(items().map(i => [i.quantity, i.price_data.unit_amount])).toEqual([[1, 6000], [1, 7000]])
  })
})

// ── saveCart: the rules for an edit ──────────────────────────────────────────
describe('saveCart for an edit', () => {
  const input = (p: Partial<CartInput>): CartInput => ({
    firstName: 'Wei', lastName: 'Chen', email: 'wei@example.com', guests: [], donation: 0, ...p,
  })
  const guestM = { firstName: 'New', lastName: 'Member', memberId: 'A0001' }
  const guestN = { firstName: 'New', lastName: 'Guest', memberId: null }
  const rm = (pos: number) => ({ orderId: 'GALA-ROOT2222', position: pos })

  beforeEach(() => { PAID_GUESTS = [paidM('GALA-ROOT2222', 2), paidN('GALA-ROOT2222', 3)] })

  it('stores the removals with the added guests', async () => {
    const c = mockConn()
    await saveCart(EV, CALLER, input({ guests: [guestN], removeGuests: [rm(2)] }))
    expect(calls(c, /INSERT INTO gala_order_removals/).map(([, p]) => p)).toEqual([['GALA-EDIT2222', PAID_GUESTS[0].id]])
    expect(calls(c, /INSERT INTO gala_attendees/)).toHaveLength(1)
  })

  it('refuses a contribution in an edit that ends in a refund', async () => {
    mockConn()
    await expect(saveCart(EV, CALLER, input({ guests: [guestM], removeGuests: [rm(3)], donation: 20 })))
      .rejects.toMatchObject({ code: 'donation_with_refund' })
  })

  it('allows a contribution with a pay-the-difference edit', async () => {
    mockConn()
    await expect(saveCart(EV, CALLER, input({ guests: [guestN], removeGuests: [rm(2)], donation: 20 }))).resolves.toBeDefined()
  })

  it('refuses a refund edit after the cancel deadline, but allows an even swap', async () => {
    mockConn()
    const closed = { ...EV, cancelDeadline: PAST }
    await expect(saveCart(closed, CALLER, input({ guests: [guestM], removeGuests: [rm(3)] }))).rejects.toMatchObject({ code: 'cancel_closed' })
    await expect(saveCart(closed, CALLER, input({ guests: [guestN], removeGuests: [rm(3)] }))).resolves.toBeDefined()
  })

  it('remove-only is allowed after registration closed while cancellations are open', async () => {
    mockConn()
    const out = await saveCart({ ...EV, closesAt: PAST }, CALLER, input({ removeGuests: [rm(2)] }))
    expect(out.cart.canPay).toBe(true)
  })

  it('remove-only with cancellations off is refused', async () => {
    mockConn()
    await expect(saveCart({ ...EV, cancelDeadline: null }, CALLER, input({ removeGuests: [rm(2)] })))
      .rejects.toMatchObject({ code: 'cancel_closed' })
  })

  it.each([
    ['the registrant',                 { orderId: 'GALA-ROOT2222', position: 1 }],
    ['a guest on someone else’s order', { orderId: 'GALA-OTHR2222', position: 2 }],
  ])('refuses to remove %s', async (_l, key) => {
    mockConn()
    await expect(saveCart(EV, CALLER, input({ removeGuests: [key] }))).rejects.toMatchObject({ code: 'bad_selection' })
  })

  it('refuses removals on a registration that is not paid yet', async () => {
    ;(findRegistration as jest.Mock).mockResolvedValue({ root: { ...ROOT, status: 'draft' }, openCart: null, paidOrders: [], expired: false })
    await expect(saveCart(EV, CALLER, input({ removeGuests: [rm(2)] }))).rejects.toMatchObject({ code: 'bad_selection' })
  })

  it('counts the guest limit net of removals', async () => {
    ;(countPaidGuests as jest.Mock).mockResolvedValue(6) // already at the max of 6
    mockConn()
    await expect(saveCart(EV, CALLER, input({ guests: [guestN] }))).rejects.toMatchObject({ code: 'too_many_guests' })
    await expect(saveCart(EV, CALLER, input({ guests: [guestN], removeGuests: [rm(2)] }))).resolves.toBeDefined()
  })

  it('an edit with nothing added, removed or donated is refused', async () => {
    mockConn()
    await expect(saveCart(EV, CALLER, input({}))).rejects.toMatchObject({ code: 'empty_topup' })
  })

  it('the saved cart previews the difference', async () => {
    mockConn()
    REMOVALS = [paidM('GALA-ROOT2222', 2)]
    ;(getAttendees as jest.Mock).mockResolvedValue([addN()])
    const out = await saveCart(EV, CALLER, input({ guests: [guestN], removeGuests: [rm(2)] }))
    expect(out.cart.change).toMatchObject({ kind: 'pay', charge: 10, fee: 0 })
    expect(out.cart.total).toBe(10)
  })
})

// ── A member finds a registration they made while signed out ─────────────────
describe('findRegistration for a signed-in member', () => {
  it('also matches a PAID registration whose verified registrant is them', async () => {
    const real = jest.requireActual('@/lib/db/gala/cart-read') as typeof import('@/lib/db/gala/cart-read')
    ;(pool.execute as jest.Mock).mockImplementation(async () => [[]])
    await real.findRegistration(1, { memberId: 'A0001', token: null })
    const [sql, params] = (pool.execute as jest.Mock).mock.calls[0]
    expect(sql).toMatch(/o\.owner_member_id = \?/)
    expect(sql).toMatch(/a\.is_registrant = 1 AND a\.member_id = \?/)
    expect(sql).toMatch(/o\.status = 'paid'/)
    expect(params).toEqual([1, 'A0001', 'A0001'])
  })
})
