/**
 * @jest-environment node
 */
/**
 * "My registrations & payments" (/portal/registrations).
 *  - every query is scoped to the one MemberID passed in (from the session)
 *  - an anonymous UNPAID draft that merely typed my ID is never mine
 *  - a guest never sees the payer's money; test events + Stripe TEST money excluded
 *  - upcoming vs past by NY calendar date
 */
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn() } }))

import { getMyEventRegistrations, getMyPayments, rowToRegistration } from '@/lib/db/my-history'
import { splitByDate } from '@/app/(member)/portal/registrations/MyHistoryClient'
import { todayInNY } from '@/app/(member)/portal/registrations/_components/rows'
import { pool } from '@/lib/db/connection'
import type { RowDataPacket } from 'mysql2/promise'

const row = (over: Record<string, unknown> = {}) => ({
  order_id: 'GALA-ROOT', status: 'paid', first_name: 'Wei', last_name: 'Chen', slug: 'gala-2027',
  title_en: 'Gala', title_zh: '年会', event_date: '2027-02-13', venue_name: 'Hall', event_status: 'open',
  is_mine: 1, people: 3, paid: '190.00', refunded: '0.00', guest_active: 0, ...over,
}) as unknown as RowDataPacket

beforeEach(() => jest.clearAllMocks())

describe('getMyEventRegistrations — query scope', () => {
  it('passes only the caller MemberID, excludes test events and top-up rows', async () => {
    ;(pool.execute as jest.Mock).mockResolvedValue([[]])
    await getMyEventRegistrations('A0042')
    const [sql, params] = (pool.execute as jest.Mock).mock.calls[0]
    expect(params.every((p: unknown) => p === 'A0042')).toBe(true)
    expect(params).toHaveLength((sql.match(/\?/g) ?? []).length)
    expect(sql).toMatch(/e\.is_test = 0/)
    expect(sql).toMatch(/o\.parent_order_id IS NULL/)
  })

  it('a registrant match by attendee MemberID requires a paid/cancelled order (no anonymous drafts)', async () => {
    ;(pool.execute as jest.Mock).mockResolvedValue([[]])
    await getMyEventRegistrations('A0042')
    const [sql] = (pool.execute as jest.Mock).mock.calls[0]
    expect(sql).toMatch(/o\.owner_member_id = \? OR \(o\.status IN \('paid','cancelled'\) AND EXISTS/)
  })
})

describe('rowToRegistration', () => {
  it.each([
    ['paid', 'registered'], ['cancelled', 'cancelled'], ['draft', 'unpaid'], ['checkout', 'unpaid'], ['waitlist', 'waitlist'],
  ])('registrant order %s → %s, with the money shown', (status, expected) => {
    const r = rowToRegistration(row({ status, refunded: '65.00' }))
    expect(r).toMatchObject({ role: 'registrant', status: expected, paid: 190, refunded: 65, registeredBy: null })
  })

  it('a guest sees who registered them, never the payer’s money', () => {
    const r = rowToRegistration(row({ is_mine: 0, guest_active: 1 }))
    expect(r).toMatchObject({ role: 'guest', status: 'registered', registeredBy: 'Wei Chen', paid: null, refunded: null })
  })

  it('a removed guest (or a cancelled registration) shows as cancelled', () => {
    expect(rowToRegistration(row({ is_mine: 0, guest_active: 0 })).status).toBe('cancelled')
    expect(rowToRegistration(row({ is_mine: 0, guest_active: 1, status: 'cancelled' })).status).toBe('cancelled')
  })

  it('a hidden (draft) event page is flagged so no manage link is offered', () => {
    expect(rowToRegistration(row({ event_status: 'draft' })).pageVisible).toBe(false)
    expect(rowToRegistration(row({ event_status: 'closed' })).pageVisible).toBe(true)
  })
})

describe('getMyPayments', () => {
  it('membership + donations for the caller only, never Stripe TEST money or gala tickets', async () => {
    ;(pool.execute as jest.Mock).mockResolvedValue([[
      { PaymentID: 'p1', paid_on: '2026-12-01', Amount: '30.00', PaymentType: 'Individual Membership', PaymentMethod: 'Stripe' },
      { PaymentID: 'p2', paid_on: '2026-02-01', Amount: '25.00', PaymentType: 'Donation', PaymentMethod: null },
    ]])
    const out = await getMyPayments('A0042')
    const [sql, params] = (pool.execute as jest.Mock).mock.calls[0]
    expect(params).toEqual(['A0042'])
    expect(sql).toMatch(/PaymentMethod <> 'Stripe \(TEST\)'/)
    expect(sql).not.toMatch(/Gala Ticket/)
    expect(out).toEqual([
      { id: 'p1', date: '2026-12-01', amount: 30, type: 'Individual Membership', category: 'membership', method: 'Stripe' },
      { id: 'p2', date: '2026-02-01', amount: 25, type: 'Donation', category: 'donation', method: null },
    ])
  })
})

describe('upcoming vs past', () => {
  it('event day itself is still upcoming; upcoming soonest first, past newest first', () => {
    const items = [{ eventDate: '2027-03-01' }, { eventDate: '2027-02-13' }, { eventDate: '2026-02-14' }, { eventDate: '2025-02-15' }]
    const { upcoming, past } = splitByDate(items, '2027-02-13')
    expect(upcoming.map(i => i.eventDate)).toEqual(['2027-02-13', '2027-03-01'])
    expect(past.map(i => i.eventDate)).toEqual(['2026-02-14', '2025-02-15'])
  })

  it('“today” is the New York date, not UTC', () => {
    expect(todayInNY(new Date('2027-02-14T03:00:00Z'))).toBe('2027-02-13')
  })
})
