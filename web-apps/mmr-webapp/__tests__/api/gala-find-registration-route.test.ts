/**
 * @jest-environment node
 */
// The public "find my registration" route must not reveal whether an email registered.
jest.mock('@/lib/db/gala', () => ({ getGalaEvent: jest.fn(async () => ({ id: 1, slug: 'gala-2027' })) }))
jest.mock('@/lib/gala/notify', () => ({ sendAccessLink: jest.fn() }))
jest.mock('@/lib/telemetry', () => ({ trackException: jest.fn() }))

import { POST } from '@/app/api/gala/[slug]/find-registration/route'
import { sendAccessLink } from '@/lib/gala/notify'

const call = (body: unknown) => POST(
  new Request('http://x/api/gala/gala-2027/find-registration', { method: 'POST', body: JSON.stringify(body) }),
  { params: { slug: 'gala-2027' } })

describe('POST /api/gala/[slug]/find-registration', () => {
  it.each([true, false])('answers the same whether or not a link was sent (sent=%s)', async sent => {
    ;(sendAccessLink as jest.Mock).mockResolvedValue(sent)
    const res = await call({ email: 'sam@example.com' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it.each([{}, { email: 'not-an-email' }, { email: 'a@b.c'.repeat(100) }])('400s a bad email %#', async body => {
    const res = await call(body)
    expect(res.status).toBe(400)
    expect(sendAccessLink).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('not-an'))
  })
})
