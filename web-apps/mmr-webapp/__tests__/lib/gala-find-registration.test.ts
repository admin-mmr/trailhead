/**
 * @jest-environment node
 */
/**
 * "Find my registration" — non-members have no login, so a registrant on a new
 * device types their email and gets a fresh private link AT THAT ADDRESS.
 *  - only the registrant email of a root order for THIS event matches
 *  - throttled per address (the form is public)
 *  - the API answers identically whether or not anything was sent
 */

jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))
jest.mock('@/lib/email/client', () => ({ sendEmail: jest.fn() }))
jest.mock('@/lib/telemetry', () => ({ trackException: jest.fn() }))

import { sendAccessLink } from '@/lib/gala/notify'
import { galaAccessLinkEmailHtml } from '@/lib/email/templates'
import { pool } from '@/lib/db/connection'
import { sendEmail } from '@/lib/email/client'
import { trackException } from '@/lib/telemetry'
import type { GalaEventRow } from '@/lib/db/gala/types'

const EV = {
  id: 1, slug: 'gala-2027', titleEn: 'Gala', titleZh: '年会', eventDate: '2999-02-13', isTest: false,
} as GalaEventRow

const ROOT_ROW = {
  order_id: 'GALA-ROOT2222', event_id: 1, parent_order_id: null, status: 'paid', email: 'sam@example.com',
  first_name: 'Sam', last_name: 'Lee', owner_member_id: null, donation: '0.00', ticket_total: '70.00',
  credit_amount: '0.00', total: '70.00',
}

function mockDb({ root = ROOT_ROW as Record<string, unknown> | null, recent = false } = {}) {
  ;(pool.execute as jest.Mock).mockImplementation(async (sql: string) => {
    if (/FROM gala_orders o\s+WHERE o.event_id = \? AND o.parent_order_id IS NULL AND o.email = \?/.test(sql)) return [root ? [root] : []]
    if (/resume_email_sent_at >/.test(sql)) return [recent ? [{ 1: 1 }] : []]
    return [{ affectedRows: 1 }]
  })
}
const calls = (re: RegExp) => (pool.execute as jest.Mock).mock.calls.filter(([sql]) => re.test(sql))

beforeEach(() => jest.clearAllMocks())

describe('sendAccessLink', () => {
  it('mints a fresh resume token and mails a private link to the registrant address', async () => {
    mockDb()
    expect(await sendAccessLink(EV, '  sam@example.com ')).toBe(true)
    // input trimmed in JS, the column is never wrapped
    const [[lookupSql, lookupParams]] = calls(/AND o.email = \?/)
    expect(lookupParams).toEqual([1, 'sam@example.com'])
    expect(lookupSql).not.toMatch(/LOWER\(|TRIM\(/)
    expect(calls(/INSERT INTO gala_order_tokens/)[0][1]).toEqual([expect.any(String), 'GALA-ROOT2222', 'resume'])
    const mail = (sendEmail as jest.Mock).mock.calls[0][0]
    expect(mail.to).toBe('sam@example.com')
    expect(mail.emailType).toBe('gala_access_link')
    expect(mail.html).toMatch(/\/gala\/gala-2027\?t=/)
    expect(calls(/SET resume_email_sent_at/)[0][1]).toEqual(['GALA-ROOT2222'])
  })

  it('mails the address ON FILE, not the typed spelling', async () => {
    mockDb({ root: { ...ROOT_ROW, email: 'Sam@Example.com' } })
    await sendAccessLink(EV, 'sam@example.com')
    expect((sendEmail as jest.Mock).mock.calls[0][0].to).toBe('Sam@Example.com')
  })

  it('sends nothing (and mints no token) when no registration has that email', async () => {
    mockDb({ root: null })
    expect(await sendAccessLink(EV, 'nobody@example.com')).toBe(false)
    expect(sendEmail).not.toHaveBeenCalled()
    expect(calls(/INSERT INTO gala_order_tokens/)).toHaveLength(0)
  })

  it('is throttled per address', async () => {
    mockDb({ recent: true })
    expect(await sendAccessLink(EV, 'sam@example.com')).toBe(false)
    expect(sendEmail).not.toHaveBeenCalled()
    expect(calls(/INSERT INTO gala_order_tokens/)).toHaveLength(0)
  })

  it('only looks at root orders that are still live (never cancelled / expired)', async () => {
    mockDb()
    await sendAccessLink(EV, 'sam@example.com')
    const [[sql]] = calls(/AND o.email = \?/)
    expect(sql).toMatch(/o.status IN \('paid','draft','checkout','waitlist'\)/)
    expect(sql).toMatch(/parent_order_id IS NULL/)
  })

  it('a test run marks the subject [TEST]', async () => {
    mockDb()
    await sendAccessLink({ ...EV, isTest: true }, 'sam@example.com')
    expect((sendEmail as jest.Mock).mock.calls[0][0].subject).toMatch(/^\[TEST\] /)
  })

  it('never throws: a mail failure is reported and returns false', async () => {
    mockDb()
    ;(sendEmail as jest.Mock).mockRejectedValueOnce(new Error('smtp down'))
    await expect(sendAccessLink(EV, 'sam@example.com')).resolves.toBe(false)
    expect(trackException).toHaveBeenCalled()
  })
})

describe('galaAccessLinkEmailHtml', () => {
  it('paid: view/change wording; draft: says it is not complete until paid', () => {
    const base = { firstName: 'Sam', eventTitle: 'Gala', url: 'https://x/gala/g?t=abc' }
    expect(galaAccessLinkEmailHtml({ ...base, paid: true })).toMatch(/View my registration/)
    const draft = galaAccessLinkEmailHtml({ ...base, paid: false })
    expect(draft).toMatch(/not complete until payment/)
    expect(draft).toMatch(/Continue registration/)
  })

  it('escapes the name', () => {
    expect(galaAccessLinkEmailHtml({ firstName: '<b>x</b>', eventTitle: 'G', url: 'https://x', paid: true }))
      .not.toMatch(/<b>x<\/b>/)
  })
})
