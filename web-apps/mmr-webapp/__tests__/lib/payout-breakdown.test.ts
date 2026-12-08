import type Stripe from 'stripe'
import {
  attachMatches, payoutCsv, payoutTotals, toPayoutLine, toPayoutSummary,
  type LineMatch, type PayoutSummary,
} from '@/lib/payouts/breakdown'

const bt = (over: Partial<Stripe.BalanceTransaction>): Stripe.BalanceTransaction =>
  ({ id: 'txn_1', object: 'balance_transaction', type: 'charge', amount: 3000, fee: 117, net: 2883,
     created: 1764979200, description: null, source: null, ...over } as Stripe.BalanceTransaction)

const charge = (pi: string, name = 'Wei Chen') =>
  ({ object: 'charge', id: 'ch_1', payment_intent: pi,
     billing_details: { name, email: 'w@example.com' }, receipt_email: null } as unknown as Stripe.Charge)

const refund = (id: string, pi: string) =>
  ({ object: 'refund', id, payment_intent: pi } as unknown as Stripe.Refund)

const membership: LineMatch = {
  memberId: 'A0201', memberName: 'Wei Chen', purpose: 'Membership $30',
  galaOrderId: null, galaSlug: null, testMode: false,
}

describe('toPayoutLine', () => {
  it('skips the payout entry itself', () => {
    expect(toPayoutLine(bt({ type: 'payout', amount: -2883 }))).toBeNull()
  })

  it('reads the payment intent and card name from an expanded charge', () => {
    const l = toPayoutLine(bt({ source: charge('pi_A') }))!
    expect(l).toMatchObject({ paymentIntentId: 'pi_A', refundId: null, cardName: 'Wei Chen', gross: 3000, fee: 117, net: 2883 })
  })

  it('reads refund id and original payment intent from an expanded refund', () => {
    const l = toPayoutLine(bt({ type: 'refund', amount: -3000, fee: 0, net: -3000, source: refund('re_1', 'pi_A') }))!
    expect(l).toMatchObject({ refundId: 're_1', paymentIntentId: 'pi_A', gross: -3000 })
  })

  it('tolerates an unexpanded source (adjustments, fees)', () => {
    const l = toPayoutLine(bt({ type: 'adjustment', source: 'adj_1' as never }))!
    expect(l.paymentIntentId).toBeNull()
  })
})

describe('attachMatches', () => {
  const pay = toPayoutLine(bt({ id: 't1', source: charge('pi_A') }))!
  const ref = toPayoutLine(bt({ id: 't2', type: 'refund', amount: -3000, fee: 0, net: -3000, source: refund('re_9', 'pi_A') }))!
  const stray = toPayoutLine(bt({ id: 't3', source: charge('pi_UNKNOWN', 'Stranger') }))!

  it('labels a payment by its payment intent', () => {
    const [r] = attachMatches([pay], new Map([['pi_A', membership]]), new Map())
    expect(r.match?.memberId).toBe('A0201')
  })

  it('prefers the gala_refunds match for a refund line', () => {
    const galaRefund = { ...membership, purpose: 'Gala refund — removed 1 person' }
    const [, r] = attachMatches([pay, ref], new Map([['pi_A', membership]]), new Map([['re_9', galaRefund]]))
    expect(r.match?.purpose).toBe('Gala refund — removed 1 person')
  })

  it('falls back to "Refund of …" for a refund made in the Stripe dashboard', () => {
    const [, r] = attachMatches([pay, ref], new Map([['pi_A', membership]]), new Map())
    expect(r.match?.purpose).toBe('Refund of Membership $30')
    expect(membership.purpose).toBe('Membership $30') // shared match not mutated
  })

  it('leaves unknown payments unmatched and counts them', () => {
    const rows = attachMatches([pay, stray], new Map([['pi_A', membership]]), new Map())
    expect(rows[1].match).toBeNull()
    expect(payoutTotals(rows).unmatched).toBe(1)
  })
})

describe('payoutTotals', () => {
  it('splits gross, refunds and fees and sums to the deposit', () => {
    const rows = attachMatches([
      toPayoutLine(bt({ id: 'a', amount: 3000, fee: 117, net: 2883, source: charge('pi_A') }))!,
      toPayoutLine(bt({ id: 'b', amount: 5000, fee: 175, net: 4825, source: charge('pi_B') }))!,
      toPayoutLine(bt({ id: 'c', type: 'refund', amount: -2500, fee: 0, net: -2500, source: refund('re_1', 'pi_B') }))!,
    ], new Map(), new Map())
    expect(payoutTotals(rows)).toEqual({ gross: 8000, fees: 292, refunds: -2500, net: 5208, payments: 2, unmatched: 3 })
  })
})

describe('toPayoutSummary', () => {
  it('formats arrival date and bank label', () => {
    const s = toPayoutSummary({
      id: 'po_1', amount: 5208, arrival_date: 1765152000, created: 1764979200, status: 'paid', automatic: true,
      failure_message: null, destination: { object: 'bank_account', bank_name: 'CHASE', last4: '6789' },
    } as unknown as Stripe.Payout)
    expect(s).toMatchObject({ arrivalDate: '2025-12-08', bankLabel: 'CHASE ····6789', status: 'paid' })
  })
})

describe('payoutCsv', () => {
  const p: PayoutSummary = {
    id: 'po_1', amount: 383, arrivalDate: '2026-12-08', createdUtc: '', status: 'paid',
    automatic: true, bankLabel: null, failureMessage: null,
  }
  const rows = attachMatches([
    toPayoutLine(bt({ id: 'a', source: charge('pi_A', '=HYPERLINK("x")') }))!,
    toPayoutLine(bt({ id: 'b', type: 'refund', amount: -2500, fee: 0, net: -2500, source: refund('re_1', 'pi_Z') }))!,
  ], new Map([['pi_A', { ...membership, memberName: '陈伟' }]]), new Map())
  const csv = payoutCsv(p, rows)

  it('starts with a BOM and keeps Chinese names', () => {
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain('陈伟')
  })
  it('neutralises formula injection in card names', () => {
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
  })
  it('keeps negative amounts numeric and ends with the deposit total', () => {
    expect(csv).toContain(',-25.00,')
    expect(csv.trim().split('\r\n').pop()).toContain('BANK DEPOSIT')
    expect(csv.trim().split('\r\n').pop()).toContain('3.83')
  })
})
