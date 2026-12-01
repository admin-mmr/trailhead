import { NextRequest, NextResponse } from 'next/server'
import { clearSessionCookie } from '@/lib/auth/session'

export const dynamic = 'force-dynamic'

/**
 * POST /api/auth/logout
 *
 * Clears both the custom mmr_session JWT and the NextAuth session cookie,
 * then redirects (303 → GET) to the login page with a goodbye banner.
 *
 * We need to clear both cookies because:
 * - mmr_session: our custom JWT used by middleware and API routes
 * - authjs.session-token / __Secure-authjs.session-token: NextAuth's cookie
 *   (if left behind, the NavbarServer or refresh-session fallback could
 *    still consider the user partially logged in)
 *
 * ⚠️ POST ONLY — never make this a GET again. Logout used to be a GET behind
 * a <Link>, and Next.js PREFETCHES every <Link> in the viewport in production:
 * the signed-in navbar's Logout link was fetched in the background on every
 * page render, which deleted mmr_session seconds after sign-in. Members saw
 * their name in the navbar, then got bounced to /login from /portal, /join's
 * member lookup and every other protected route (diagnosed 12-01 via the
 * middleware ?why=no_cookie traces). Use <LogoutButton>, which POSTs a form.
 */
export function POST(req: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.nextUrl).origin
  // 303 so the browser follows with a GET (a 307 would re-POST to /login)
  const res = NextResponse.redirect(new URL('/login?goodbye=1', origin), 303)

  // Clear our custom session
  res.cookies.set(clearSessionCookie())

  // Clear NextAuth session cookie (name differs by environment)
  // In production (HTTPS): __Secure-authjs.session-token
  // In development (HTTP):  authjs.session-token
  const isSecure = process.env.NODE_ENV === 'production'

  res.cookies.set({
    name: isSecure ? '__Secure-authjs.session-token' : 'authjs.session-token',
    value: '',
    maxAge: 0,
    path: '/',
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
  })

  // Also clear the non-prefixed variant just in case (some NextAuth configs use it)
  if (isSecure) {
    res.cookies.set({
      name: 'authjs.session-token',
      value: '',
      maxAge: 0,
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
    })
  }

  return res
}

/**
 * GET /api/auth/logout — deliberately does NOT sign anyone out (see above).
 * Prefetches, link previews, crawlers and old bookmarks land here; send them
 * somewhere harmless instead of deleting the session.
 */
export function GET(req: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.nextUrl).origin
  return NextResponse.redirect(new URL('/', origin), 303)
}
