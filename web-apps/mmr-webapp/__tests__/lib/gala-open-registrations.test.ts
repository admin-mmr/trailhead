/**
 * @jest-environment node
 */
// "Event registration" links (home page + member dashboard) list only REAL
// events that are open and before their close — never a hidden draft or a test run.
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn() } }))

import { getOpenRegistrations } from '@/lib/db/gala/listing'
import { pool } from '@/lib/db/connection'

describe('getOpenRegistrations', () => {
  it('filters to open, non-test events before the close, soonest first', async () => {
    ;(pool.execute as jest.Mock).mockResolvedValue([[]])
    await getOpenRegistrations()
    const [sql] = (pool.execute as jest.Mock).mock.calls[0]
    expect(sql).toMatch(/status = 'open'/)
    expect(sql).toMatch(/is_test = 0/)
    expect(sql).toMatch(/registration_closes_at > UTC_TIMESTAMP\(\)/)
    expect(sql).toMatch(/ORDER BY event_date/)
  })

  it('maps rows to the client shape', async () => {
    ;(pool.execute as jest.Mock).mockResolvedValue([[{
      slug: 'gala-2027', title_en: 'Gala', title_zh: '年会', event_date: '2027-02-13',
      venue_name: null, closes_at: '2027-01-16T04:59:59Z',
    }]])
    expect(await getOpenRegistrations()).toEqual([{
      slug: 'gala-2027', titleEn: 'Gala', titleZh: '年会', eventDate: '2027-02-13',
      venueName: null, closesAt: '2027-01-16T04:59:59Z',
    }])
  })
})
