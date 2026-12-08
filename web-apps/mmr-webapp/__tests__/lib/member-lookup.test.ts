/**
 * @jest-environment node
 */
/**
 * "Find my member ID" (/member-lookup, public). MemberID + last name is the
 * only check behind poll votes and gala member pricing, so:
 *  - a typed NAME never returns a full ID; a typed ID never returns a full name
 *  - the browser only ever holds an opaque ref, and the email path re-runs the
 *    same search to resolve it (a forged ref sends nothing)
 *  - the full ID goes only to the address on file, once per cooldown
 */
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn() } }))
jest.mock('@/lib/email/client', () => ({ sendEmail: jest.fn() }))

import { pool } from '@/lib/db/connection'
import { sendEmail } from '@/lib/email/client'
import { emailMemberLookup, lookupRef, searchMemberLookup } from '@/lib/db/member-lookup'
import { maskEmail, maskMemberId, maskName, parseLookupQuery } from '@/lib/member-lookup-shared'
import { getRequiredTier } from '@/lib/access'
import { allow, resetRateLimits } from '@/lib/rate-limit'
import { memberIdLookupEmailHtml } from '@/lib/email/templates'

const WEI = { MemberID: 'A0127', FirstName: 'Wei', LastName: 'Chen', District: 'Queens', Email: 'wei.chen@example.com', Status: 'active', Expiration: '2027-03-31' }

function mockDb({ rows = [WEI] as Record<string, unknown>[], recent = false } = {}) {
  ;(pool.execute as jest.Mock).mockImplementation(async (sql: string) => {
    if (/FROM notification_log/.test(sql)) return [recent ? [{ 1: 1 }] : []]
    if (/FROM members/.test(sql)) return [rows]
    return [[]]
  })
}
const memberSql = () => (pool.execute as jest.Mock).mock.calls.filter(([s]) => /FROM members/.test(s))

beforeEach(() => { jest.clearAllMocks(); resetRateLimits() })

describe('parseLookupQuery', () => {
  it('normalises a member ID', () => {
    expect(parseLookupQuery(' a0127 ')).toEqual({ kind: 'id', memberId: 'A0127' })
  })
  it('needs a first AND last name, each 2+ chars', () => {
    expect(parseLookupQuery('Chen')).toBe('need_two_names')
    expect(parseLookupQuery('W')).toBe('too_short')
    expect(parseLookupQuery('W Chen')).toBe('too_short')
    expect(parseLookupQuery('  Wei   Chen ')).toEqual({ kind: 'name', first: 'Wei', last: 'Chen' })
    expect(parseLookupQuery('Mary Ann Lee')).toEqual({ kind: 'name', first: 'Mary Ann', last: 'Lee' })
  })
})

describe('masking', () => {
  it('hides the middle of IDs, names and emails', () => {
    expect(maskMemberId('A0127')).toBe('A0••7')
    expect(maskName('Wei')).toBe('W••')
    expect(maskEmail('wei.chen@example.com')).toBe('w•••@example.com')
  })
})

describe('searchMemberLookup', () => {
  it('a typed name shows the name but only a masked ID', async () => {
    mockDb()
    const [m] = await searchMemberLookup({ kind: 'name', first: 'Wei', last: 'Chen' })
    expect(m).toEqual({ ref: lookupRef('A0127'), name: 'Wei Chen', memberId: 'A0••7', district: 'Queens', hasEmail: true })
    expect(JSON.stringify(m)).not.toContain('A0127')
    expect(JSON.stringify(m)).not.toContain('example.com')
  })

  it('a typed ID shows the ID but only a masked name', async () => {
    mockDb()
    const [m] = await searchMemberLookup({ kind: 'id', memberId: 'A0127' })
    expect(m.memberId).toBe('A0127')
    expect(m.name).toBe('W•• C•••')
  })

  it('searches both name orders, never wraps the columns, and escapes LIKE wildcards', async () => {
    mockDb({ rows: [] })
    await searchMemberLookup({ kind: 'name', first: 'W%', last: 'Ch_n' })
    const [[sql, params]] = memberSql()
    expect(sql).not.toMatch(/LOWER\(|TRIM\(/)
    expect(params).toContain('Ch\\_n%')       // last name, normal order
    expect(params).toContain('W\\%%')         // first name used as last name, reversed order
    expect(sql).toMatch(/LIMIT 5/)
  })
})

describe('emailMemberLookup', () => {
  const Q = { kind: 'name', first: 'Wei', last: 'Chen' } as const

  it('mails the full ID to the address on file and returns only a masked address', async () => {
    mockDb()
    const res = await emailMemberLookup(Q, lookupRef('A0127'))
    expect(res).toEqual({ ok: true, sentTo: 'w•••@example.com' })
    const arg = (sendEmail as jest.Mock).mock.calls[0][0]
    expect(arg.to).toBe('wei.chen@example.com')
    expect(arg.memberId).toBe('A0127')
    expect(arg.emailType).toBe('member_id_lookup')
    expect(arg.html).toContain('A0127')
  })

  it('a ref that is not in this search sends nothing', async () => {
    mockDb()
    expect(await emailMemberLookup(Q, lookupRef('A0999'))).toEqual({ ok: false, code: 'not_found' })
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('no email on file → says so, sends nothing', async () => {
    mockDb({ rows: [{ ...WEI, Email: '  ' }] })
    expect(await emailMemberLookup(Q, lookupRef('A0127'))).toEqual({ ok: false, code: 'no_email' })
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('inside the cooldown it answers the same but does not send again', async () => {
    mockDb({ recent: true })
    expect(await emailMemberLookup(Q, lookupRef('A0127'))).toEqual({ ok: true, sentTo: 'w•••@example.com' })
    expect(sendEmail).not.toHaveBeenCalled()
    const [[sql, params]] = (pool.execute as jest.Mock).mock.calls.filter(([s]) => /notification_log/.test(s))
    expect(sql).toMatch(/status = 'sent'/)
    expect(params).toEqual(['A0127', 'member_id_lookup'])
  })
})

describe('plumbing', () => {
  it('page and API are public (people who need this cannot sign in)', () => {
    expect(getRequiredTier('/member-lookup')).toBe('public')
    expect(getRequiredTier('/api/member-lookup/email')).toBe('public')
    expect(getRequiredTier('/api/members/search')).toBe('member')
  })

  it('rate limit blocks after max hits in a window, then resets', () => {
    for (let i = 0; i < 3; i++) expect(allow('k', 3, 1000, 0)).toBe(true)
    expect(allow('k', 3, 1000, 10)).toBe(false)
    expect(allow('k', 3, 1000, 1000)).toBe(true)
  })

  it('email escapes the name and skips the renew button for active members', () => {
    const html = memberIdLookupEmailHtml({ firstName: '<b>x', lastName: 'Chen', memberId: 'A0127', district: null, status: 'active', expiresAt: '2027-03-31', email: 'a@b.c' })
    expect(html).not.toContain('<b>x')
    expect(html).not.toContain('/join')
    const lapsed = memberIdLookupEmailHtml({ firstName: 'Wei', lastName: 'Chen', memberId: 'A0127', district: null, status: 'expired', expiresAt: '2025-03-31', email: 'a@b.c' })
    expect(lapsed).toContain('/join')
  })
})

describe('send failure', () => {
  it('a failed send is reported as send_failed, not success', async () => {
    mockDb()
    ;(sendEmail as jest.Mock).mockRejectedValueOnce(new Error('GAS email_send failed: quota'))
    expect(await emailMemberLookup({ kind: 'name', first: 'Wei', last: 'Chen' }, lookupRef('A0127')))
      .toEqual({ ok: false, code: 'send_failed' })
  })
})
