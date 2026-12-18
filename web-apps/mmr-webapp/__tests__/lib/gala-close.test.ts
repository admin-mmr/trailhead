/**
 * Closing registration: soft close (late check-in for drafts started before
 * it), hard close (nothing unpaid can be paid; open Stripe pages cancelled),
 * payment reminders, one-person-once, and New York time handling.
 */

jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/stripe', () => ({ getStripe: jest.fn() }))
jest.mock('@/lib/email/client', () => ({ sendEmail: jest.fn() }))

import { canPayOrder, isRegistrationOpen } from '@/lib/db/gala/event'
import { assertNoDuplicatesInCart, assertNotAlreadyRegistered } from '@/lib/db/gala/members'
import { GalaError, type GalaEventRow } from '@/lib/db/gala/types'
import { csvCell, hardCloseRegistration, sendPayReminders } from '@/lib/gala/admin-actions'
import { nyLocalToUtcIso, utcIsoToNyLocal } from '@/lib/gala-time'
import { pool } from '@/lib/db/connection'
import { getStripe } from '@/lib/stripe'
import { sendEmail } from '@/lib/email/client'

const CLOSE = '2027-01-16T04:59:59Z' // end of Jan 15 in New York
const EV: GalaEventRow = {
  id: 1, slug: 'gala-2027', titleEn: 'Gala', titleZh: null, eventDate: '2027-02-13', startTime: null, endTime: null, venueName: null, venueAddress: null, highlightsUrl: null, closesAt: CLOSE,
  capacity: 250, memberPrice: 60, nonmemberPrice: 70, youthPrice: 30, maxGuests: 6, status: 'open', isTest: false, cancelDeadline: null,
}
const before = '2027-01-10T12:00:00Z'
const after  = '2027-01-17T12:00:00Z'
const draft = (createdAt: string, status = 'draft') => ({ createdAt, status })

describe('soft close / late check-in / hard close', () => {
  it('open before the close time, closed after', () => {
    expect(isRegistrationOpen(EV, new Date(before))).toBe(true)
    expect(isRegistrationOpen(EV, new Date(after))).toBe(false)
    expect(isRegistrationOpen({ ...EV, status: 'closed' }, new Date(before))).toBe(false)
  })

  it('after a soft close, only a draft started BEFORE the close may still pay', () => {
    expect(canPayOrder(EV, draft(before), new Date(after))).toBe(true)
    expect(canPayOrder(EV, draft('2027-01-16T05:00:00Z'), new Date(after))).toBe(false)
  })

  it('late check-in ends after the event day (New York)', () => {
    expect(canPayOrder(EV, draft(before), new Date('2027-02-14T04:00:00Z'))).toBe(true)  // 11pm Feb 13 NY
    expect(canPayOrder(EV, draft(before), new Date('2027-02-14T06:00:00Z'))).toBe(false) // 1am Feb 14 NY
  })

  it('a hard close or an expired order can never pay', () => {
    expect(canPayOrder({ ...EV, status: 'closed' }, draft(before), new Date(before))).toBe(false)
    expect(canPayOrder(EV, draft(before, 'expired'), new Date(before))).toBe(false)
  })
})

describe('New York time', () => {
  it('converts winter (EST) and summer (EDT) wall times', () => {
    expect(nyLocalToUtcIso('2027-01-15T23:59')).toBe('2027-01-16T04:59:00.000Z')
    expect(nyLocalToUtcIso('2026-07-04T12:00')).toBe('2026-07-04T16:00:00.000Z')
    expect(utcIsoToNyLocal('2027-01-16T04:59:00.000Z')).toBe('2027-01-15T23:59')
    expect(nyLocalToUtcIso('not a date')).toBeNull()
  })
})

describe('one person, one seat', () => {
  const p = (firstName: string, lastName: string, memberId: string | null = null) => ({ firstName, lastName, memberId })

  it('rejects the same name twice in one cart (case/space-insensitive) and the same member ID', () => {
    expect(() => assertNoDuplicatesInCart([p('Wei', 'Chen'), p(' wei ', 'CHEN')])).toThrow(GalaError)
    expect(() => assertNoDuplicatesInCart([p('Wei', 'Chen', 'A1'), p('W.', 'Chen', 'A1')])).toThrow(/listed more than once/)
    expect(() => assertNoDuplicatesInCart([p('Wei', 'Chen'), p('Mei', 'Chen')])).not.toThrow()
  })

  it('rejects someone already paid / mid-payment on another order, by name or member ID', async () => {
    const db = { execute: jest.fn().mockResolvedValue([[{ first_name: 'Wei', last_name: 'Chen', member_id: 'A1' }]]) }
    const err = await assertNotAlreadyRegistered(1, [p('Wei', 'Chen', 'A1')], 'GALA-ME', db as any).catch(e => e)
    expect(err).toBeInstanceOf(GalaError)
    expect(err.code).toBe('already_registered')
    expect(err.zh).toMatch(/已报名/)
    const [sql, params] = db.execute.mock.calls[0]
    expect(sql).toMatch(/o\.status = 'paid'/)
    expect(sql).not.toMatch(/LOWER|TRIM/)
    expect(params).toEqual([1, 'GALA-ME', 'Wei', 'Chen', 'A1'])
  })
})

describe('hardCloseRegistration', () => {
  it('closes first, cancels open Stripe pages, expires unpaid — but leaves a payment already completing', async () => {
    const calls: string[] = []
    ;(pool.execute as jest.Mock).mockReset().mockImplementation(async (sql: string, params: unknown[]) => {
      calls.push(sql)
      if (/SELECT order_id, status, stripe_session_id/.test(sql)) {
        return [[
          { order_id: 'D1', status: 'draft',    stripe_session_id: null },
          { order_id: 'C1', status: 'checkout', stripe_session_id: 'cs_open' },
          { order_id: 'C2', status: 'checkout', stripe_session_id: 'cs_done' },
        ]]
      }
      if (/SET status = 'expired'/.test(sql)) return [{ affectedRows: (params as string[]).length }]
      return [{ affectedRows: 1 }]
    })
    const expire = jest.fn(async (id: string) => { if (id === 'cs_done') throw new Error('already complete') })
    const retrieve = jest.fn(async () => ({ status: 'complete' }))
    ;(getStripe as jest.Mock).mockReturnValue({ checkout: { sessions: { expire, retrieve } } })

    const res = await hardCloseRegistration(EV)
    expect(calls[0]).toMatch(/UPDATE gala_events SET status = \?/)
    expect(expire).toHaveBeenCalledWith('cs_open')
    expect(res).toEqual({ expired: 2, paymentInFlight: ['C2'] })
    const expireCall = (pool.execute as jest.Mock).mock.calls.find(([s]) => /SET status = 'expired'/.test(s))
    expect(expireCall[1]).toEqual(['D1', 'C1'])
    expect(expireCall[0]).not.toMatch(/stripe_session_id = NULL/) // kept so a racing payment still books
  })
})

describe('sendPayReminders', () => {
  const row = (id: string, createdAt: string, extra: Record<string, unknown> = {}) => ({
    order_id: id, event_id: 1, parent_order_id: null, owner_member_id: null, status: 'draft',
    first_name: 'Wei', last_name: 'Chen', email: `${id}@example.com`, donation_amount: '0',
    created_at: createdAt, reminded_at: null, ...extra,
  })

  beforeEach(() => {
    ;(sendEmail as jest.Mock).mockReset().mockResolvedValue(undefined)
    ;(pool.execute as jest.Mock).mockReset().mockImplementation(async (sql: string) => {
      if (/FROM gala_orders o\s+WHERE o.event_id/.test(sql)) {
        return [[
          row('EARLY', before),                                            // started before close → remind
          row('LATE', '2027-01-16T05:00:00Z'),                             // after close → cannot pay
          row('MEMBER', before, { owner_member_id: 'A1' }),                // signed-in → no token
          row('RECENT', before, { reminded_at: new Date().toISOString() }) // within cooldown
        ]]
      }
      if (/FROM gala_attendees WHERE order_id/.test(sql)) {
        return [[{ position: 1, is_registrant: 1, first_name: 'Wei', last_name: 'Chen', member_id: null, price_type: 'nonmember', price: '70' }]]
      }
      return [{ affectedRows: 1 }]
    })
  })

  it('emails only payable drafts, skips the cooldown, and mints a link token for anonymous ones only', async () => {
    jest.useFakeTimers().setSystemTime(new Date(after))
    const res = await sendPayReminders(EV)
    jest.useRealTimers()
    expect(res).toEqual({ sent: 2, skipped: 1, failed: 0, remaining: 0 })
    const to = (sendEmail as jest.Mock).mock.calls.map(c => c[0].to)
    expect(to).toEqual(['EARLY@example.com', 'MEMBER@example.com'])
    const tokens = (pool.execute as jest.Mock).mock.calls.filter(([s]) => /INSERT INTO gala_order_tokens/.test(s))
    expect(tokens).toHaveLength(1)
    expect(tokens[0][1][1]).toBe('EARLY')
    expect((sendEmail as jest.Mock).mock.calls[0][0].html).toMatch(/\?t=/)
    expect((sendEmail as jest.Mock).mock.calls[1][0].html).not.toMatch(/\?t=/)
  })

  it('sends nothing after a hard close', async () => {
    expect(await sendPayReminders({ ...EV, status: 'closed' })).toMatchObject({ sent: 0 })
    expect(sendEmail).not.toHaveBeenCalled()
  })
})

describe('csvCell', () => {
  it('quotes and defuses spreadsheet formulas', () => {
    expect(csvCell('Chen, "Wei"')).toBe('"Chen, ""Wei"""')
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell(null)).toBe('""')
  })
})
