// ============================================================
// middleware.ts — Edge-compatible access control
//
// Enforces the access tiers defined in lib/access.ts:
//   public  → pass through
//   member  → must have a valid session (any status)
//   active  → must have a valid session AND status === 'active'
//   admin   → must have a valid session, active status, AND be in the admins table
//             (admin DB check happens at the route handler level since we can't
//              query MySQL at the edge; middleware only checks active status)
//
// Inactive / pending members hitting an 'active' route are redirected
// to /membership/inactive (not to /login) so they see a helpful message
// with a renewal CTA rather than a confusing login screen.
// ============================================================

import { NextRequest, NextResponse, type NextFetchEvent } from 'next/server'
import { jwtVerify }                  from 'jose'
import { getRequiredTier }            from '@/lib/access'
import { trackTrace }                 from '@/lib/telemetry'

const SECRET = new TextEncoder().encode(process.env.JWT_SECRET!)

// ── Rejection diagnostics (12-01) ─────────────────────────────────────────────
// Prod middleware was bouncing signed-in members to /login while server
// components accepted the same cookie. These codes say WHY a request was
// rejected — never a cookie, token or secret value. They go to App Insights AND
// onto the redirect as ?why= (the redirect works even if this runtime cannot
// see APPLICATIONINSIGHTS_CONNECTION_STRING, which is itself a suspect).
export type RejectReason =
  | 'no_cookie'          // no mmr_session cookie reached middleware
  | 'secret_missing'     // JWT_SECRET is unset in the middleware runtime
  | `verify_${string}`   // jose rejected the token: verify_ERR_JWT_EXPIRED etc.

export function rejectReason(hasToken: boolean, err?: unknown): RejectReason {
  if (!hasToken) return 'no_cookie'
  if (!process.env.JWT_SECRET) return 'secret_missing'
  const code = (err as { code?: unknown } | undefined)?.code
  const name = err instanceof Error ? err.name : 'unknown'
  return `verify_${typeof code === 'string' ? code : name}`
}

export async function middleware(req: NextRequest, event?: NextFetchEvent) {
  const { pathname } = req.nextUrl
  const tier = getRequiredTier(pathname)

  // Forward the pathname as a header so server-component layouts can read it
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-pathname', pathname)

  // Public routes — no checks needed (but still forward the pathname header)
  if (tier === 'public') {
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const token = req.cookies.get('mmr_session')?.value
  if (!token) return reject(req, rejectReason(false), event)

  try {
    const { payload } = await jwtVerify(token, SECRET)

    // 'admin' tier at the edge: require active status (actual admin check in route handlers)
    if ((tier === 'active' || tier === 'admin') && payload.status !== 'active') {
      const dest = new URL('/membership/inactive', req.url)
      dest.searchParams.set('from', pathname)
      dest.searchParams.set('status', String(payload.status ?? 'inactive'))
      return NextResponse.redirect(dest)
    }

    return NextResponse.next({ request: { headers: requestHeaders } })
  } catch (err) {
    return reject(req, rejectReason(true, err), event)
  }
}

function reject(req: NextRequest, why: RejectReason, event?: NextFetchEvent): NextResponse {
  const cookieHeader = req.headers.get('cookie') ?? ''
  const sent = trackTrace('middleware rejected session', {
    why,
    path: req.nextUrl.pathname,
    // Counts and lengths only — enough to spot a duplicated or truncated cookie
    sessionCookieCount: String((cookieHeader.match(/(?:^|;\s*)mmr_session=/g) ?? []).length),
    cookieHeaderLength: String(cookieHeader.length),
    tokenLength: String(req.cookies.get('mmr_session')?.value.length ?? 0),
    jwtSecretLength: String(process.env.JWT_SECRET?.length ?? 0),
  }, 2 /* Warning */)
  event?.waitUntil?.(sent)
  return toLogin(req, why)
}

function toLogin(req: NextRequest, why: RejectReason): NextResponse {
  const url = new URL('/login', req.url)
  url.searchParams.set('from', req.nextUrl.pathname)
  url.searchParams.set('why', why)
  return NextResponse.redirect(url)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|woff2?|ttf|otf|eot|css|js)).*)',
  ],
}
