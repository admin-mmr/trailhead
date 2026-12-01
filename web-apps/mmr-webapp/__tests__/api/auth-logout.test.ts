/**
 * @jest-environment node
 *
 * Logout must be POST-only. It used to be a GET behind a <Link>, and Next.js
 * prefetches links in the viewport — the background prefetch deleted
 * mmr_session seconds after every sign-in (12-01).
 */
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/auth/logout/route'

const req = (method: string) => new NextRequest('https://my.mmrunners.org/api/auth/logout', { method })

function clearedCookies(res: Response): string[] {
  return (res.headers.get('set-cookie') ?? '')
    .split(/,(?=\s*[^;=\s]+=)/)
    .filter(c => /max-age=0/i.test(c))
    .map(c => c.trim().split('=')[0])
}

describe('/api/auth/logout', () => {
  it('POST clears mmr_session and the NextAuth cookie, then 303s to the goodbye page', () => {
    const res = POST(req('POST'))
    expect(res.status).toBe(303)
    expect(res.headers.get('location')).toMatch(/\/login\?goodbye=1$/)
    expect(clearedCookies(res)).toEqual(expect.arrayContaining(['mmr_session']))
  })

  it('GET (prefetch, link preview, crawler, old bookmark) clears NOTHING', () => {
    const res = GET(req('GET'))
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(res.status).toBe(303)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/')
  })
})
