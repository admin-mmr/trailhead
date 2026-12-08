import { allocateFee, categorize, reconcile, isYmd, type ReconcileInput, type StripeTxn } from '@/lib/stripe-reconcile-shared'
import { reconToCsv, csvCell } from '@/lib/stripe-reconcile-csv'

const txn = (o: Partial<StripeTxn>): StripeTxn => ({
  id: 'txn_1', type: 'charge', created: 1_800_000_000, availableOn: 1_800_100_000, status: 'available',
  amountCents: 3000, feeCents: 117, netCents: 2883, description: null, paymentIntentId: 'pi_1', refundId: null, ...o,
})

const base = (o: Partial<ReconcileInput> = {}): ReconcileInput => ({
  from: '2026-12-01', to: '2026-12-07', mode: 'live', txns: [], knownPaymentIntents: new Set(),
  bookings: [], bookedInRange: [], galaOrders: [], galaRefunds: [], webhookStatus: new Map(), ...o,
})

describe('allocateFee', () => {
  it('splits proportionally and always sums to the fee', () => {
    const s = allocateFee(407, [12000, 1000])
    expect(s.reduce((a, b) => a + b, 0)).toBe(407)
    expect(s).toEqual([376, 31])
  })
  it('puts the remainder on the largest line', () => {
    expect(allocateFee(10, [100, 100, 100])).toEqual([4, 3, 3])
  })
  it('handles no lines and zero totals', () => {
    expect(allocateFee(50, [])).toEqual([])
    expect(allocateFee(50, [0, 0])).toEqual([50, 0])
  })
})

describe('categorize', () => {
  it.each([
    ['Individual Membership', 'Membership'], ['Family Membership', 'Family membership'],
    ['Family Upgrade', 'Family membership'], ['Gala Ticket', 'Gala ticket'], ['Donation', 'Donation'], ['Misc', 'Other'],
  ])('%s → %s', (pt, cat) => expect(categorize(pt)).toBe(cat))
})

describe('reconcile', () => {
  it('matches a membership charge and attributes the whole fee', () => {
    const r = reconcile(base({
      txns: [txn({})],
      bookings: [{ paymentIntentId: 'pi_1', paymentType: 'Individual Membership', amountCents: 3000, memberId: 'A0201', memberName: 'X Y', paymentDate: '2026-12-01' }],
    }))
    expect(r.rows[0].issue).toBeNull()
    expect(r.rows[0].lines[0].feeCents).toBe(117)
    expect(r.payments).toEqual({ count: 1, grossCents: 3000, feeCents: 117, netCents: 2883 })
    expect(r.byCategory).toEqual([{ category: 'Membership', count: 1, grossCents: 3000, feeCents: 117, netCents: 2883 }])
    expect(r.issueCount).toBe(0)
  })

  it('splits a gala charge into ticket + donation with shared fee', () => {
    const r = reconcile(base({
      txns: [txn({ amountCents: 13000, feeCents: 407, netCents: 12593, paymentIntentId: 'pi_g' })],
      bookings: [
        { paymentIntentId: 'pi_g', paymentType: 'Gala Ticket', amountCents: 12000, memberId: null, memberName: null, paymentDate: null },
        { paymentIntentId: 'pi_g', paymentType: 'Donation', amountCents: 1000, memberId: null, memberName: null, paymentDate: null },
      ],
      galaOrders: [{ paymentIntentId: 'pi_g', orderId: 'G1', eventSlug: 'gala-2027' }],
    }))
    expect(r.rows[0].galaOrderId).toBe('G1')
    const fees = Object.fromEntries(r.byCategory.map(c => [c.category, c.feeCents]))
    expect(fees).toEqual({ 'Gala ticket': 376, Donation: 31 })
    expect(r.byCategory.reduce((s, c) => s + c.grossCents, 0)).toBe(13000)
  })

  it('flags unbooked charges, amount mismatches and unknown refunds', () => {
    const r = reconcile(base({
      txns: [
        txn({ id: 'a', paymentIntentId: 'pi_none' }),
        txn({ id: 'b', paymentIntentId: 'pi_short' }),
        txn({ id: 'c', type: 'refund', amountCents: -2500, feeCents: 0, netCents: -2500, refundId: 're_x', paymentIntentId: 'pi_short' }),
        txn({ id: 'd', type: 'payout', amountCents: -10000, feeCents: 0, netCents: -10000, paymentIntentId: null }),
      ],
      bookings: [{ paymentIntentId: 'pi_short', paymentType: 'Donation', amountCents: 2000, memberId: null, memberName: null, paymentDate: null }],
      webhookStatus: new Map([['pi_none', 'gala_amount_mismatch']]),
    }))
    const byId = Object.fromEntries(r.rows.map(x => [x.txn.id, x]))
    expect(byId.a.issue).toBe('unbooked')
    expect(byId.a.webhookStatus).toBe('gala_amount_mismatch')
    expect(byId.b.issue).toBe('amount_mismatch')
    expect(byId.c.issue).toBe('refund_unknown')
    expect(byId.d).toBeUndefined()
    expect(r.otherByType).toEqual([{ type: 'payout', count: 1, amountCents: -10000, feeCents: 0 }])
    // category gross still sums to Stripe gross despite the mismatch
    expect(r.byCategory.reduce((s, c) => s + c.grossCents, 0)).toBe(r.payments.grossCents)
  })

  it('matches a refund issued from /admin/gala', () => {
    const r = reconcile(base({
      txns: [txn({ type: 'refund', amountCents: -2500, feeCents: 0, netCents: -2500, refundId: 're_1' })],
      galaRefunds: [{ stripeRefundId: 're_1', orderId: 'G9', amountCents: 2500 }],
    }))
    expect(r.rows[0]).toMatchObject({ kind: 'refund', issue: null, galaOrderId: 'G9' })
    expect(r.refunds.netCents).toBe(-2500)
  })

  it('reports DB card bookings Stripe does not know', () => {
    const r = reconcile(base({
      knownPaymentIntents: new Set(['pi_ok']),
      bookedInRange: [
        { paymentIntentId: 'pi_ok', paymentType: 'Donation', amountCents: 500, memberId: null, memberName: null, paymentDate: null },
        { paymentIntentId: 'pi_ghost', paymentType: 'Family Membership', amountCents: 5000, memberId: 'A1', memberName: null, paymentDate: null },
      ],
    }))
    expect(r.missingInStripe.map(m => m.paymentIntentId)).toEqual(['pi_ghost'])
    expect(r.issueCount).toBe(1)
  })
})

describe('csv', () => {
  it('neutralises formula injection and quotes commas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('-25.00')).toBe('-25.00')
    expect(csvCell('Wan, Yi')).toBe('"Wan, Yi"')
  })
  it('puts Stripe totals on the first line of a split charge only', () => {
    const r = reconcile(base({
      txns: [txn({ amountCents: 13000, feeCents: 407, netCents: 12593, paymentIntentId: 'pi_g' })],
      bookings: [
        { paymentIntentId: 'pi_g', paymentType: 'Gala Ticket', amountCents: 12000, memberId: null, memberName: null, paymentDate: null },
        { paymentIntentId: 'pi_g', paymentType: 'Donation', amountCents: 1000, memberId: null, memberName: null, paymentDate: null },
      ],
    }))
    const lines = reconToCsv(r).trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1].split(',')[6]).toBe('4.07')
    expect(lines[2].split(',')[6]).toBe('')
    expect(lines[2].split(',')[11]).toBe('0.31')
  })
})

describe('isYmd', () => {
  it('accepts real dates only', () => {
    expect(isYmd('2026-12-07')).toBe(true)
    expect(isYmd('2026-02-30')).toBe(false)
    expect(isYmd('2026-1-1')).toBe(false)
    expect(isYmd(null)).toBe(false)
  })
})
