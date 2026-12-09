/**
 * An abandoned cart whose person already paid on another order (A0388, 12-08:
 * left the payment page, started over on another device, paid) must not be
 * reminded to pay, nor counted as "not paid yet".
 */
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))

import { pool } from '@/lib/db/connection'
import { paidElsewhereSql } from '@/lib/db/gala/paid-elsewhere'
import { getGalaStats, listGalaOrders, ordersToRemind } from '@/lib/db/gala/admin'
import type { GalaEventRow } from '@/lib/db/gala/types'

const execute = pool.execute as jest.Mock
const ev = { id: 7 } as GalaEventRow
const flat = (s: string) => s.replace(/\s+/g, ' ')

describe('paidElsewhereSql', () => {
  const sql = flat(paidElsewhereSql('o'))

  it('looks only at PAID ROOT orders of the same event, other than this one', () => {
    expect(sql).toContain("p.status = 'paid'")
    expect(sql).toContain('p.event_id = o.event_id')
    expect(sql).toContain('p.order_id <> o.order_id')
    expect(sql).toContain('p.parent_order_id IS NULL')
    // an unpaid top-up of a paid registration is real money owed — never suppressed
    expect(sql).toContain('o.parent_order_id IS NULL')
  })

  it('same person = same verified registrant MemberID, or same email AND same registrant name', () => {
    expect(sql).toContain('pa.member_id IS NOT NULL AND pa.member_id = oa.member_id')
    expect(sql).toContain('pa.cancelled_at IS NULL')
    expect(sql).toMatch(/o\.email <> '' AND p\.email = o\.email AND p\.first_name = o\.first_name AND p\.last_name = o\.last_name/)
  })

  it('keeps the indexed columns bare (no LOWER/TRIM)', () => {
    expect(sql).not.toMatch(/LOWER|TRIM/)
  })

  it('uses the alias it is given', () => {
    expect(flat(paidElsewhereSql('x'))).toContain('p.order_id <> x.order_id')
  })
})

describe('admin queries skip people who already paid', () => {
  beforeEach(() => execute.mockReset())

  it('payment reminders exclude them', async () => {
    execute.mockResolvedValueOnce([[]])
    await ordersToRemind(ev)
    expect(flat(execute.mock.calls[0][0])).toContain(`${flat(paidElsewhereSql('o'))} IS NULL`)
  })

  it('"Not paid yet" stats move them to their own bucket', async () => {
    execute
      .mockResolvedValueOnce([[
        { bucket: 'draft', orders: 1, people: 1, members: 0, nonmembers: 1 },
        { bucket: 'paid', orders: 13, people: 15, members: 10, nonmembers: 5 },
        { bucket: 'paid_elsewhere', orders: 1, people: 1, members: 1, nonmembers: 0 },
      ]])
      .mockResolvedValueOnce([[{ tickets: 0, donations: 0 }]])
      .mockResolvedValueOnce([[{ refunded: 0, fees: 0, failed: 0 }]])
      .mockResolvedValue([[{ taken: 15 }]])
    const s = await getGalaStats(ev)
    expect(s.pending.draft).toEqual({ orders: 1, people: 1 })
    expect(s.pending.checkout).toEqual({ orders: 0, people: 0 })
    expect(s.pending.paidElsewhere).toEqual({ orders: 1, people: 1 })
    expect(flat(execute.mock.calls[0][0])).toContain('GROUP BY bucket')
  })

  it('the orders list names the paid order', async () => {
    execute
      .mockResolvedValueOnce([[{
        order_id: 'GALA-2RZV6C3T', event_id: 7, status: 'checkout', first_name: 'Manleung', last_name: 'Cheung',
        email: 'x@example.com', hold_lapsed: 1, paid_elsewhere: 'GALA-NW3BSC6G',
      }]])
      .mockResolvedValueOnce([[]])
    const [o] = await listGalaOrders(ev)
    expect(o.paidElsewhere).toBe('GALA-NW3BSC6G')
  })
})
