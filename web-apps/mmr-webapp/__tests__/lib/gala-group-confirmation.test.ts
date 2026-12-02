/**
 * @jest-environment node
 */
/**
 * After payment the full confirmation goes to everyone in the group: the
 * registrant, every guest at the email typed on the form, else a member guest
 * at the address on file (by verified MemberID). One copy per address; a test
 * run never mails a member's on-file address.
 */

jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/email/client', () => ({ sendEmail: jest.fn() }))

import { galaRecipients, sendGalaPaidEmails } from '@/lib/gala/notify'
import { galaConfirmationEmailHtml } from '@/lib/email/templates'
import { CartSchema } from '@/lib/gala/route-helpers'
import { pool } from '@/lib/db/connection'
import { sendEmail } from '@/lib/email/client'

const order = { email: 'wei@example.com', firstName: 'Wei', ownerMemberId: 'A0001' }
const a = (firstName: string, email: string | null, memberId: string | null = null, isRegistrant = false) =>
  ({ firstName, email, memberId, isRegistrant })

describe('galaRecipients', () => {
  const onFile = new Map([['A0002', 'mei@club.org'], ['A0003', 'WEI@example.com']])

  it('registrant first, then typed guest emails, then member addresses on file', () => {
    const r = galaRecipients(order, [
      a('Wei', null, 'A0001', true), a('Mei', null, 'A0002'), a('Sam', 'sam@example.com'), a('Kid', null),
    ], onFile, false)
    expect(r).toEqual([
      { to: 'wei@example.com', firstName: 'Wei', memberId: 'A0001', guest: false },
      { to: 'mei@club.org',    firstName: 'Mei', memberId: 'A0002', guest: true },
      { to: 'sam@example.com', firstName: 'Sam', memberId: null,    guest: true },
    ])
  })

  it('a typed email beats the address on file', () => {
    const r = galaRecipients(order, [a('Mei', 'mei.personal@example.com', 'A0002')], onFile, false)
    expect(r.map(x => x.to)).toEqual(['wei@example.com', 'mei.personal@example.com'])
  })

  it('sends one copy per address (case-insensitive) — a family sharing one inbox gets one email', () => {
    const r = galaRecipients(order, [a('Kid', ' Wei@Example.com '), a('Bo', null, 'A0003')], onFile, false)
    expect(r.map(x => x.to)).toEqual(['wei@example.com'])
  })

  it('test run: typed tester emails yes, members’ on-file addresses never', () => {
    const r = galaRecipients(order, [a('Mei', null, 'A0002'), a('Sam', 'sam@example.com')], onFile, true)
    expect(r.map(x => x.to)).toEqual(['wei@example.com', 'sam@example.com'])
  })
})

describe('guest confirmation email', () => {
  const base = {
    firstName: 'Sam', eventTitle: 'Gala', eventDate: '2027-02-13', orderId: 'GALA-ABC',
    attendees: [{ name: 'Wei Chen', priceType: 'member' as const, price: 60 }, { name: 'Sam <b>', priceType: 'nonmember' as const, price: 70 }],
    ticketTotal: 130, donation: 20, total: 150, manageUrl: 'https://x/gala/gala-2027',
  }

  it('is the full confirmation — everyone, prices, receipt, order — and says who registered them', () => {
    const html = galaConfirmationEmailHtml({ ...base, registeredBy: 'Wei Chen' })
    expect(html).toMatch(/Wei Chen<\/strong> registered and paid for you/)
    expect(html).toMatch(/已为您报名并付款/)
    expect(html).toContain('Sam &lt;b&gt;')
    expect(html).toContain('$150.00')
    expect(html).toContain('GALA-ABC')
  })

  it('has no manage button for guests (only the registrant can change the order)', () => {
    expect(galaConfirmationEmailHtml({ ...base, registeredBy: 'Wei Chen' })).not.toMatch(/View or add guests/)
    expect(galaConfirmationEmailHtml(base)).toMatch(/View or add guests/)
  })

  it('a top-up lists the whole group when it is bigger than this payment', () => {
    const html = galaConfirmationEmailHtml({ ...base, isTopUp: true, groupNames: ['Wei Chen', 'Mei Chen', 'Sam <b>'] })
    expect(html).toMatch(/Everyone in your group/)
    expect(html).toContain('Mei Chen')
    expect(galaConfirmationEmailHtml({ ...base, groupNames: ['Wei Chen', 'Sam'] })).not.toMatch(/Everyone in your group/)
  })
})

describe('sendGalaPaidEmails', () => {
  beforeEach(() => {
    ;(sendEmail as jest.Mock).mockReset()
    ;(pool.execute as jest.Mock).mockReset().mockImplementation(async (sql: string) => {
      if (/FROM gala_orders/.test(sql) && /WHERE order_id = \?/.test(sql)) {
        return [[{
          order_id: 'GALA-1', event_id: 1, parent_order_id: null, owner_member_id: null, status: 'paid',
          first_name: 'Wei', last_name: 'Chen', email: 'wei@example.com', wechat_id: null, team: null,
          donation_amount: '0', ticket_total: '190', total: '190',
        }]]
      }
      if (/FROM gala_events/.test(sql)) return [[{ slug: 'gala-2027', title_en: 'Gala', title_zh: null, is_test: 0, event_date: '2027-02-13' }]]
      if (/FROM gala_attendees WHERE order_id/.test(sql)) {
        return [[
          { position: 1, is_registrant: 1, first_name: 'Wei', last_name: 'Chen', email: null, member_id: null, price_type: 'nonmember', price: '70' },
          { position: 2, is_registrant: 0, first_name: 'Mei', last_name: 'Chen', email: null, member_id: 'A0002', price_type: 'member', price: '60' },
          { position: 3, is_registrant: 0, first_name: 'Sam', last_name: 'Li', email: 'sam@example.com', member_id: null, price_type: 'member', price: '60' },
        ]]
      }
      if (/FROM members/.test(sql)) return [[{ MemberID: 'A0002', Email: 'mei@club.org' }]]
      return [[]]
    })
  })

  it('mails everyone in the group, and one failed address does not stop the rest', async () => {
    ;(sendEmail as jest.Mock).mockImplementation(async (m: { to: string }) => {
      if (m.to === 'mei@club.org') throw new Error('bounce')
    })
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    await sendGalaPaidEmails('GALA-1', true)
    spy.mockRestore()
    const calls = (sendEmail as jest.Mock).mock.calls.map(c => c[0])
    expect(calls.map(c => c.to).sort()).toEqual(['mei@club.org', 'sam@example.com', 'wei@example.com'])
    expect(calls.find(c => c.to === 'wei@example.com').emailType).toBe('gala_confirmation')
    expect(calls.find(c => c.to === 'sam@example.com').emailType).toBe('gala_guest_confirmation')
    expect(calls.find(c => c.to === 'sam@example.com').html).toMatch(/Wei Chen<\/strong> registered and paid for you/)
    expect(calls.every(c => /Mei Chen/.test(c.html) && /Sam Li/.test(c.html))).toBe(true)
  })
})

describe('cart validation', () => {
  const cart = (email: unknown) => ({
    firstName: 'Wei', lastName: 'Chen', email: 'wei@example.com', donation: 0,
    guests: [{ firstName: 'Sam', lastName: 'Li', email }],
  })
  it('guest email is optional but must be an email when given', () => {
    expect(CartSchema.safeParse(cart(undefined)).success).toBe(true)
    expect(CartSchema.safeParse(cart(null)).success).toBe(true)
    expect(CartSchema.safeParse(cart('')).success).toBe(true)
    expect(CartSchema.safeParse(cart(' sam@example.com ')).success).toBe(true)
    expect(CartSchema.safeParse(cart('not-an-email')).success).toBe(false)
  })
})
