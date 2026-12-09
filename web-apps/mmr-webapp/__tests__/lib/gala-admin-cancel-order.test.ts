/**
 * Admin "Cancel this unpaid registration": one unpaid order → 'expired',
 * with its Stripe payment page closed first. Paid money is never touched.
 */
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/stripe', () => ({ getStripe: jest.fn() }))
jest.mock('@/lib/email/client', () => ({ sendEmail: jest.fn() }))

import { cancelPendingOrder } from '@/lib/gala/admin-actions'
import { GalaError, type GalaEventRow } from '@/lib/db/gala/types'
import { pool } from '@/lib/db/connection'
import { getStripe } from '@/lib/stripe'

const EV = { id: 1, slug: 'gala-2027' } as GalaEventRow
const execute = pool.execute as jest.Mock

/** Order row as gala_orders returns it; overrides per test. */
const orderRow = (o: Record<string, unknown> = {}) => ({
  order_id: 'GALA-AAAA1111', event_id: 1, parent_order_id: null, status: 'draft', owner_member_id: null,
  first_name: 'Wei', last_name: 'Chen', email: 'w@example.com', stripe_session_id: null,
  ticket_total: 60, credit_amount: 0, donation_amount: 0, total: 60, created_at: '2026-12-08 16:51:03', ...o,
})

const stripe = { checkout: { sessions: { expire: jest.fn(), retrieve: jest.fn() } } }

function db(row: Record<string, unknown> | null) {
  execute.mockReset().mockImplementation(async (sql: string) => {
    if (/SELECT [\s\S]* FROM gala_orders WHERE order_id = \?/.test(sql)) return [row ? [row] : []]
    if (/UPDATE gala_orders SET status = 'expired'/.test(sql)) return [{ affectedRows: 1 }]
    return [[]]
  })
}
const expiredIds = () => execute.mock.calls
  .filter(([sql]) => /UPDATE gala_orders SET status = 'expired'/.test(sql)).map(([, ids]) => ids)

beforeEach(() => {
  ;(getStripe as jest.Mock).mockReturnValue(stripe)
  stripe.checkout.sessions.expire.mockReset().mockResolvedValue({})
  stripe.checkout.sessions.retrieve.mockReset()
})

describe('cancelPendingOrder', () => {
  it('a saved draft is marked expired, no Stripe call', async () => {
    db(orderRow())
    await cancelPendingOrder(EV, 'GALA-AAAA1111')
    expect(expiredIds()).toEqual([['GALA-AAAA1111']])
    expect(stripe.checkout.sessions.expire).not.toHaveBeenCalled()
  })

  it('an abandoned payment page is closed at Stripe first, then expired', async () => {
    db(orderRow({ status: 'checkout', stripe_session_id: 'cs_live_1' }))
    await cancelPendingOrder(EV, 'GALA-AAAA1111')
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith('cs_live_1')
    expect(expiredIds()).toEqual([['GALA-AAAA1111']])
  })

  it('a page Stripe already expired on its own still gets cancelled here', async () => {
    db(orderRow({ status: 'checkout', stripe_session_id: 'cs_live_1' }))
    stripe.checkout.sessions.expire.mockRejectedValue(new Error('already expired'))
    stripe.checkout.sessions.retrieve.mockResolvedValue({ status: 'expired' })
    await cancelPendingOrder(EV, 'GALA-AAAA1111')
    expect(expiredIds()).toEqual([['GALA-AAAA1111']])
  })

  it('refuses when the payment has just completed at Stripe — the webhook books it', async () => {
    db(orderRow({ status: 'checkout', stripe_session_id: 'cs_live_1' }))
    stripe.checkout.sessions.expire.mockRejectedValue(new Error('session complete'))
    stripe.checkout.sessions.retrieve.mockResolvedValue({ status: 'complete' })
    await expect(cancelPendingOrder(EV, 'GALA-AAAA1111')).rejects.toMatchObject({ status: 409, code: 'payment_processing' })
    expect(expiredIds()).toEqual([])
  })

  it.each(['paid', 'cancelled', 'expired'])('refuses a %s order', async status => {
    db(orderRow({ status }))
    await expect(cancelPendingOrder(EV, 'GALA-AAAA1111')).rejects.toMatchObject({ status: 409, code: 'not_pending' })
    expect(expiredIds()).toEqual([])
  })

  it('404s an unknown order or one from another event', async () => {
    db(null)
    await expect(cancelPendingOrder(EV, 'GALA-NOPE')).rejects.toBeInstanceOf(GalaError)
    db(orderRow({ event_id: 2 }))
    await expect(cancelPendingOrder(EV, 'GALA-AAAA1111')).rejects.toMatchObject({ status: 404 })
    expect(expiredIds()).toEqual([])
  })

  it('a waitlist entry can be cancelled too', async () => {
    db(orderRow({ status: 'waitlist' }))
    await cancelPendingOrder(EV, 'GALA-AAAA1111')
    expect(expiredIds()).toEqual([['GALA-AAAA1111']])
  })
})
