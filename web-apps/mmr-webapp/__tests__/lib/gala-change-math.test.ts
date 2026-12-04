/**
 * Editing a PAID gala registration — the pricing rule, every permutation.
 * changeTotals() is the one function the page preview, the save checks,
 * checkout and the instant settle all use, so these cases are the contract:
 *   net > 0  → pay the difference (+ donation), NO $5 fee
 *   net = 0  → nothing to pay or refund (a donation alone is still charged)
 *   net < 0  → refund the difference minus $5 (never below 0)
 * Prices as configured for 2027: member $60, non-member $70.
 */

import { allocateRefund, changeTotals, refundFor } from '@/lib/gala-shared'

const M = { price: 60 } // member ticket
const N = { price: 70 } // non-member ticket

type Case = [
  label: string, added: { price: number }[], removed: { price: number }[], donation: number,
  expected: { kind: 'pay' | 'even' | 'refund'; charge: number; fee: number; refund: number; creditUsed: number },
]

const CASES: Case[] = [
  // 1–2: add only — a plain top-up, no fee ever
  ['1. add a member',                        [M],       [],        0, { kind: 'pay',    charge: 60,  fee: 0, refund: 0,   creditUsed: 0 }],
  ['2. add a non-member',                    [N],       [],        0, { kind: 'pay',    charge: 70,  fee: 0, refund: 0,   creditUsed: 0 }],
  ['   add a member and a non-member',       [M, N],    [],        0, { kind: 'pay',    charge: 130, fee: 0, refund: 0,   creditUsed: 0 }],
  // 3–4: remove only — refund minus $5
  ['3. remove a member',                     [],        [M],       0, { kind: 'refund', charge: 0,   fee: 5, refund: 55,  creditUsed: 0 }],
  ['4. remove a non-member',                 [],        [N],       0, { kind: 'refund', charge: 0,   fee: 5, refund: 65,  creditUsed: 0 }],
  ['   remove a member and a non-member',    [],        [M, N],    0, { kind: 'refund', charge: 0,   fee: 5, refund: 125, creditUsed: 0 }],
  // 5: one add + one remove in the same edit
  ['5. swap member for member',              [M],       [M],       0, { kind: 'even',   charge: 0,   fee: 0, refund: 0,   creditUsed: 60 }],
  ['5. swap non-member for non-member',      [N],       [N],       0, { kind: 'even',   charge: 0,   fee: 0, refund: 0,   creditUsed: 70 }],
  ['5. add non-member, remove member',       [N],       [M],       0, { kind: 'pay',    charge: 10,  fee: 0, refund: 0,   creditUsed: 60 }],
  ['5. add member, remove non-member',       [M],       [N],       0, { kind: 'refund', charge: 0,   fee: 5, refund: 5,   creditUsed: 60 }],
  // 6: several added, one removed
  ['6. add 3 (m,m,n), remove non-member',    [M, M, N], [N],       0, { kind: 'pay',    charge: 120, fee: 0, refund: 0,   creditUsed: 70 }],
  ['6. add 3 (m,n,n), remove member',        [M, N, N], [M],       0, { kind: 'pay',    charge: 140, fee: 0, refund: 0,   creditUsed: 60 }],
  ['6. add 2 non-members, remove member',    [N, N],    [M],       0, { kind: 'pay',    charge: 80,  fee: 0, refund: 0,   creditUsed: 60 }],
  // 6: several removed, one added
  ['6. remove 3 (m,n,n), add member',        [M],       [M, N, N], 0, { kind: 'refund', charge: 0,   fee: 5, refund: 135, creditUsed: 60 }],
  ['6. remove 3 (m,m,n), add non-member',    [N],       [M, M, N], 0, { kind: 'refund', charge: 0,   fee: 5, refund: 115, creditUsed: 70 }],
  ['6. remove 2 members, add non-member',    [N],       [M, M],    0, { kind: 'refund', charge: 0,   fee: 5, refund: 45,  creditUsed: 70 }],
  // several each way
  ['   add 2 members, remove m + n',         [M, M],    [M, N],    0, { kind: 'refund', charge: 0,   fee: 5, refund: 5,   creditUsed: 120 }],
  ['   add 2 non-members, remove 2 members', [N, N],    [M, M],    0, { kind: 'pay',    charge: 20,  fee: 0, refund: 0,   creditUsed: 120 }],
  ['   add m + n, remove n + m (reordered)', [M, N],    [N, M],    0, { kind: 'even',   charge: 0,   fee: 0, refund: 0,   creditUsed: 130 }],
  // donations
  ['   add a member + $10 contribution',     [M],       [],        10, { kind: 'pay',   charge: 70,  fee: 0, refund: 0,   creditUsed: 0 }],
  ['   even swap + $25 contribution',        [M],       [M],       25, { kind: 'pay',   charge: 25,  fee: 0, refund: 0,   creditUsed: 60 }],
  ['   pay-difference swap + $5',            [N],       [M],       5,  { kind: 'pay',   charge: 15,  fee: 0, refund: 0,   creditUsed: 60 }],
  ['   contribution only, no guests',        [],        [],        40, { kind: 'pay',   charge: 40,  fee: 0, refund: 0,   creditUsed: 0 }],
]

describe('changeTotals — every add/remove permutation', () => {
  it.each(CASES)('%s', (_label, added, removed, donation, expected) => {
    expect(changeTotals(added, removed, donation)).toMatchObject(expected)
  })

  it.each(CASES)('%s — money balances: charge − refund − fee = added + donation − removed', (_l, added, removed, donation) => {
    const r = changeTotals(added, removed, donation)
    const add = added.reduce((s, a) => s + a.price, 0)
    const rem = removed.reduce((s, a) => s + a.price, 0)
    if (r.kind === 'refund') {
      // a refund never carries a donation (the save refuses that combination)
      expect(r.refund + r.fee).toBe(rem - add)
    } else {
      expect(r.charge).toBe(add + donation - rem)
    }
  })

  it.each(CASES.filter(c => c[4].kind !== 'refund'))('%s — paying (or even) never costs the $5 fee', (_l, a, r, d) => {
    expect(changeTotals(a, r, d).fee).toBe(0)
  })

  it('the fee never makes a refund negative (difference under $5)', () => {
    expect(changeTotals([{ price: 60 }], [{ price: 63 }])).toMatchObject({ kind: 'refund', fee: 3, refund: 0 })
    expect(changeTotals([{ price: 60 }], [{ price: 65 }])).toMatchObject({ kind: 'refund', fee: 5, refund: 0 })
    expect(changeTotals([{ price: 60 }], [{ price: 65.01 }])).toMatchObject({ kind: 'refund', fee: 5, refund: 0.01 })
  })

  it('is exact to the cent (no float drift)', () => {
    expect(changeTotals([{ price: 0.1 }, { price: 0.2 }], [], 0).charge).toBe(0.3)
    expect(changeTotals([], [{ price: 70.1 }, { price: 60.2 }]).refund).toBe(125.3)
  })

  it('an empty edit is even and moves no money', () => {
    expect(changeTotals([], [], 0)).toMatchObject({ kind: 'even', charge: 0, fee: 0, refund: 0 })
  })

  it('removing everyone (registrant included) matches a full cancellation', () => {
    const viaChange = changeTotals([], [M, M, N])
    expect({ fee: viaChange.fee, refund: viaChange.refund }).toEqual({ fee: refundFor(190).fee, refund: refundFor(190).refund })
  })
})

describe('allocateRefund — where the refund comes from', () => {
  it('a plain removal across two card payments: $5 taken once, from the larger', () => {
    expect(allocateRefund([{ orderId: 'root', gross: 70 }, { orderId: 'top', gross: 60 }])).toEqual([
      { orderId: 'root', gross: 70, fee: 5, amount: 65 },
      { orderId: 'top', gross: 60, fee: 0, amount: 60 },
    ])
  })

  it('removed value that paid for added guests is kept first, then the fee', () => {
    // remove n (root) + m (top-up), add m: refund = 130 − 60 − 5 = 65
    const out = allocateRefund([{ orderId: 'root', gross: 70 }, { orderId: 'top', gross: 60 }], 60)
    expect(out).toEqual([
      { orderId: 'root', gross: 70, fee: 5, amount: 5 },
      { orderId: 'top', gross: 60, fee: 0, amount: 60 },
    ])
    expect(out.reduce((s, o) => s + o.amount, 0)).toBe(65)
  })

  it('credit larger than the biggest order spills into the next one', () => {
    const out = allocateRefund([{ orderId: 'a', gross: 70 }, { orderId: 'b', gross: 60 }], 100)
    expect(out).toEqual([
      { orderId: 'a', gross: 70, fee: 0, amount: 0 },
      { orderId: 'b', gross: 60, fee: 5, amount: 25 },
    ])
  })

  it('never refunds an order more than its removed tickets', () => {
    for (const credit of [0, 10, 60, 70, 125, 130]) {
      for (const o of allocateRefund([{ orderId: 'a', gross: 70 }, { orderId: 'b', gross: 60 }], credit)) {
        expect(o.amount + o.fee).toBeLessThanOrEqual(o.gross)
        expect(o.amount).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('matches changeTotals for every refund permutation (single order)', () => {
    for (const [, added, removed, donation, exp] of CASES.filter(c => c[4].kind === 'refund')) {
      const t = changeTotals(added, removed, donation)
      const gross = removed.reduce((s, a) => s + a.price, 0)
      const [o] = allocateRefund([{ orderId: 'root', gross }], t.creditUsed)
      expect(o.amount).toBe(exp.refund)
      expect(o.fee).toBe(exp.fee)
    }
  })
})
