/**
 * @jest-environment node
 */
/**
 * Tester feedback 12-01: hide a big seat count, show time / venue / last
 * year's photos, and check a member ID against the last name while typing.
 */

jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn(), getConnection: jest.fn() } }))

import { formatEventDate, formatTimeRange, mapsUrl } from '@/lib/gala-time'
import { rowToEvent } from '@/lib/db/gala/event'
import { localCheck } from '@/app/(public)/gala/[slug]/_components/useMemberChecks'
import { estimate } from '@/app/(public)/gala/[slug]/_components/SummaryPanel'
import { guestAgeProblem } from '@/app/(public)/gala/[slug]/_components/useGalaCart'
import { galaConfirmationEmailHtml } from '@/lib/email/templates'
import { POST as checkMembersRoute } from '@/app/api/gala/[slug]/check-members/route'
import { pool } from '@/lib/db/connection'
import type { GalaEventPublic, MemberCheck } from '@/lib/gala-shared'

describe('event date, time and venue', () => {
  it('formats the date with weekday, without a timezone shift', () => {
    expect(formatEventDate('2027-02-13', 'en')).toBe('Saturday, February 13, 2027')
    expect(formatEventDate('2027-02-13', 'zh')).toMatch(/2027年2月13日星期六/)
  })

  it('formats the time range in both languages', () => {
    expect(formatTimeRange('16:30', '22:30', 'en')).toBe('4:30 PM – 10:30 PM')
    expect(formatTimeRange('16:30', '22:30', 'zh')).toMatch(/下午\s?4:30 – 下午\s?10:30/)
    expect(formatTimeRange('16:30', null, 'en')).toBe('4:30 PM')
    expect(formatTimeRange(null, '22:30', 'en')).toBe('')
  })

  it('builds a Maps link only when there is an address', () => {
    expect(mapsUrl('Grand Jade Banquet', '46-45 Kissena Blvd, Flushing, NY 11355'))
      .toBe('https://www.google.com/maps/search/?api=1&query=Grand%20Jade%20Banquet%2C%2046-45%20Kissena%20Blvd%2C%20Flushing%2C%20NY%2011355')
    expect(mapsUrl('Grand Jade Banquet', null)).toBeNull()
  })

  it('never passes a non-http(s) highlights link from the DB to the page', () => {
    const base = { id: 1, slug: 's', title_en: 'G', event_date: '2027-02-13', registration_closes_at: 'x',
                   capacity: 1, member_price: 60, nonmember_price: 70, max_guests: 6, status: 'open', is_test: 0 }
    expect(rowToEvent({ ...base, highlights_url: 'https://photos.app.goo.gl/x' } as never).highlightsUrl).toBe('https://photos.app.goo.gl/x')
    expect(rowToEvent({ ...base, highlights_url: 'javascript:alert(1)' } as never).highlightsUrl).toBeNull()
    expect(rowToEvent({ ...base, highlights_url: null } as never).highlightsUrl).toBeNull()
  })

  it('confirmation email shows time and venue', () => {
    const html = galaConfirmationEmailHtml({
      firstName: 'Wei', eventTitle: 'Gala', eventDate: '2027-02-13', eventTime: '4:30 PM – 10:30 PM',
      venueName: 'Grand Jade Banquet', venueAddress: '46-45 Kissena Blvd', orderId: 'G', attendees: [],
      ticketTotal: 0, donation: 0, total: 0, manageUrl: '/gala/x',
    })
    expect(html).toContain('4:30 PM – 10:30 PM')
    expect(html).toContain('Grand Jade Banquet')
    expect(html).toContain('46-45 Kissena Blvd')
  })
})

describe('live member check', () => {
  const cache = new Map<string, MemberCheck>([['A0001|chen', 'member'], ['A0002|chen', 'unverified']])

  it('no ID = non-member, no request; ID without last name = not checked yet', () => {
    expect(localCheck({ memberId: '', lastName: 'Chen' }, cache)).toBe('nonmember')
    expect(localCheck({ memberId: 'A0001', lastName: ' ' }, cache)).toBeUndefined()
  })

  it('reads the cached answer, case/space-insensitively; unknown pairs are pending', () => {
    expect(localCheck({ memberId: ' a0001 ', lastName: 'CHEN' }, cache)).toBe('member')
    expect(localCheck({ memberId: 'A0002', lastName: 'Chen' }, cache)).toBe('unverified')
    expect(localCheck({ memberId: 'A0003', lastName: 'Chen' }, cache)).toBeUndefined()
  })

  it('a wrong ID / last name is priced as non-member straight away; pending rows assume member', () => {
    const ev = { memberPrice: 60, nonmemberPrice: 70, youthPrice: 30 } as GalaEventPublic
    const form = {
      firstName: 'Wei', lastName: 'Chen', email: '', wechatId: '', team: '', memberId: 'A0002', donation: '', removeGuests: [],
      guests: [{ firstName: 'Mei', lastName: 'Chen', memberId: 'A0001', email: '', ageGroup: 'adult' as const },
               { firstName: 'Bo', lastName: 'Li', memberId: 'A0009', email: '', ageGroup: 'adult' as const }],
    }
    const t = estimate(form, ev, false, false, false, { registrant: 'unverified', guests: ['member', undefined], pending: true })
    expect(t).toMatchObject({ memberCount: 2, nonmemberCount: 1, ticketTotal: 190 })
  })

  it('a youth guest is half price whatever the member check; an under-5 costs nothing', () => {
    const ev = { memberPrice: 60, nonmemberPrice: 70, youthPrice: 30 } as GalaEventPublic
    const form = {
      firstName: 'Wei', lastName: 'Chen', email: '', wechatId: '', team: '', memberId: '', donation: '', removeGuests: [],
      guests: [{ firstName: 'Mei', lastName: 'Chen', memberId: 'A0001', email: '', ageGroup: 'youth' as const },
               { firstName: 'Bo', lastName: 'Chen', memberId: '', email: '', ageGroup: 'under5' as const }],
    }
    const t = estimate(form, ev, false, true, true, { guests: ['member', undefined], pending: false })
    expect(t).toMatchObject({ memberCount: 1, nonmemberCount: 0, youthCount: 1, ticketTotal: 90 })
  })

  it('guestAgeProblem: an age is required and under-5s are not sent', () => {
    const g = { firstName: 'A', lastName: 'B', memberId: '', email: '' }
    expect(guestAgeProblem([{ ...g, ageGroup: 'adult' }, { ...g, ageGroup: 'youth' }])).toBeNull()
    expect(guestAgeProblem([{ ...g, ageGroup: '' }])?.zh).toContain('年龄')
    expect(guestAgeProblem([{ ...g, ageGroup: 'under5' }])?.zh).toContain('无需报名')
  })

  describe('POST /api/gala/[slug]/check-members', () => {
    const call = (body: unknown) => checkMembersRoute(
      new Request('http://x/api/gala/gala-2027/check-members', { method: 'POST', body: JSON.stringify(body) }),
      { params: { slug: 'gala-2027' } })

    beforeEach(() => {
      ;(pool.execute as jest.Mock).mockReset().mockImplementation(async (sql: string) => {
        if (/FROM gala_events/.test(sql)) {
          return [[{ id: 1, slug: 'gala-2027', title_en: 'G', event_date: '2027-02-13', registration_closes_at: '2027-01-16T04:59:59Z',
                     capacity: 250, member_price: 60, nonmember_price: 70, max_guests: 6, status: 'open', is_test: 0 }]]
        }
        if (/FROM members/.test(sql)) {
          return [[{ MemberID: 'A0001', LastName: 'Chen', Status: 'active', District: 'Queens' },
                   { MemberID: 'A0005', LastName: 'Li', Status: 'inactive', District: 'New Jersey (excl. JC)' }]]
        }
        return [[]]
      })
    })

    it('returns a check per row, and a Team only where ID + last name matched — never a name or status', async () => {
      const res = await call({ people: [
        { memberId: 'a0001', lastName: 'chen' }, { memberId: 'A0001', lastName: 'Wang' },
        { memberId: 'A9999', lastName: 'Chen' }, { memberId: 'A0005', lastName: 'Li' }, { memberId: null, lastName: 'Zhao' },
      ] })
      const d = await res.json()
      expect(res.status).toBe(200)
      expect(d).toEqual({
        ok: true,
        checks: ['member', 'unverified', 'unverified', 'inactive', 'nonmember'],
        teams:  ['queens', null, null, 'new_jersey', null],   // a wrong last name learns nothing
      })
    })

    it('rejects a malformed or oversized request', async () => {
      expect((await call({ people: [] })).status).toBe(400)
      expect((await call({ people: Array(22).fill({ memberId: 'A1', lastName: 'x' }) })).status).toBe(400)
      expect((await call('nope')).status).toBe(400)
    })
  })
})
