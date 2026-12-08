import { groupPayout, type StripePayout } from '@/lib/stripe-reconcile-payouts'
import { makeContext, reconcile, type StripeTxn } from '@/lib/stripe-reconcile-shared'
import { payoutsToCsv } from '@/lib/stripe-reconcile-csv'

const txn = (o: Partial<StripeTxn>): StripeTxn => ({
  id: 'txn', type: 'charge', created: 1_800_000_000, availableOn: 1_800_500_000, status: 'available',
  amountCents: 3000, feeCents: 117, netCents: 2883, description: null, paymentIntentId: null, refundId: null, ...o,
})
const payout = (o: Partial<StripePayout> = {}): StripePayout => ({
  id: 'po_1', amountCents: 13444, arrivalDate: 1_800_600_000, status: 'paid', automatic: true, description: null, ...o,
})
const line = (pi: string, paymentType: string, amountCents: number, memberId: string | null = null) =>
  ({ paymentIntentId: pi, paymentType, amountCents, memberId, memberName: null, paymentDate: null })

// The Dec 7 transfer from the screenshot: 4 × $30 memberships + a $20 upgrade
const dec7 = [
  ...[1, 2, 3, 4].map(i => txn({ id: `t${i}`, created: 1_800_000_000 + i, paymentIntentId: `pi_${i}` })),
  txn({ id: 't5', created: 1_800_000_005, amountCents: 2000, feeCents: 88, netCents: 1912, paymentIntentId: 'pi_5' }),
  txn({ id: 'tp', type: 'payout', amountCents: -13444, feeCents: 0, netCents: -13444 }),
]
const ctx = makeContext(
  [1, 2, 3, 4].map(i => line(`pi_${i}`, 'Individual Membership', 3000, `A000${i}`)).concat(line('pi_5', 'Family Upgrade', 2000, 'A0009')),
  [], [], new Map())

describe('groupPayout', () => {
  it('itemises a payout and adds up to the deposit', () => {
    const g = groupPayout(payout(), dec7, ctx)
    expect(g.itemized).toBe(true)
    expect(g.rows).toHaveLength(5)               // the payout's own txn is not content
    expect(g.grossCents).toBe(14000)
    expect(g.feeCents).toBe(556)
    expect(g.gapCents).toBe(0)
    expect(g.rows.every(r => r.issue === null)).toBe(true)
    expect(g.rows[0].lines[0].memberId).toBe('A0001')
  })

  it('reports a gap when the contents do not sum to the deposit', () => {
    expect(groupPayout(payout({ amountCents: 13500 }), dec7, ctx).gapCents).toBe(56)
  })

  it('nets refunds and Stripe fees inside the payout', () => {
    const g = groupPayout(payout({ amountCents: 2883 - 1000 - 200 }), [
      txn({ id: 'a', paymentIntentId: 'pi_1' }),
      txn({ id: 'r', type: 'refund', amountCents: -1000, feeCents: 0, netCents: -1000, refundId: 're_1' }),
      txn({ id: 'f', type: 'stripe_fee', amountCents: -200, feeCents: 0, netCents: -200 }),
    ], ctx)
    expect(g.rows.map(r => r.kind)).toEqual(['payment', 'refund'])
    expect(g.otherCents).toBe(-200)
    expect(g.gapCents).toBe(0)
    expect(g.rows[1].issue).toBe('refund_unknown')
  })

  it('marks manual payouts as not itemised', () => {
    const g = groupPayout(payout({ automatic: false }), null, ctx)
    expect(g).toMatchObject({ itemized: false, rows: [], gapCents: 0 })
  })

  it('flags a charge in the payout that was never booked', () => {
    const g = groupPayout(payout({ amountCents: 2883 }), [txn({ id: 'x', paymentIntentId: 'pi_unknown' })], ctx)
    expect(g.rows[0].issue).toBe('unbooked')
  })
})

describe('payoutsToCsv', () => {
  it('puts the payout amount on its first line only', () => {
    const r = reconcile({
      from: '2026-12-01', to: '2026-12-07', mode: 'live', txns: [], knownPaymentIntents: new Set(),
      bookings: [], bookedInRange: [], galaOrders: [], galaRefunds: [], webhookStatus: new Map(),
    })
    r.payouts = [groupPayout(payout(), dec7, ctx), groupPayout(payout({ id: 'po_m', automatic: false, amountCents: 500 }), null, ctx)]
    const lines = payoutsToCsv(r).trim().split('\r\n')
    expect(lines).toHaveLength(1 + 5 + 1)
    expect(lines[1].split(',')[3]).toBe('134.44')
    expect(lines[2].split(',')[3]).toBe('')
    expect(lines[6]).toContain('not itemised')
  })
})
