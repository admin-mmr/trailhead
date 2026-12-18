// ============================================================
// lib/gala/route-helpers.ts — shared plumbing for /api/gala/* routes
//
// /api/gala is 'public' at the edge (non-members register too). Identity is
// decided here: the mmr_session cookie wins; otherwise the anonymous resume
// token from the `x-gala-token` header. Never from the request body.
// ============================================================

import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withApiHandler } from '@/lib/api-handler'
import { getSession } from '@/lib/auth/session'
import { GalaError, type GalaCaller } from '@/lib/db/gala'
import { GALA_LIMITS, GALA_TEAM_VALUES, GALA_TICKET_AGES } from '@/lib/gala-shared'

export const GALA_TOKEN_HEADER = 'x-gala-token'

export async function getCaller(req: Request): Promise<GalaCaller> {
  const session = await getSession()
  if (session?.memberId) return { memberId: session.memberId, token: null }
  const token = req.headers.get(GALA_TOKEN_HEADER)?.trim() || null
  // base64url of 32 bytes is 43 chars; anything else cannot be one of ours
  return { memberId: null, token: token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null }
}

const name = z.string().trim().min(1).max(GALA_LIMITS.nameMax)
const optionalMemberId = z.string().trim().max(GALA_LIMITS.memberIdMax).nullish()

export const CartSchema = z.object({
  firstName: name,
  lastName:  name,
  email:     z.string().trim().email().max(GALA_LIMITS.emailMax),
  wechatId:  z.string().trim().max(GALA_LIMITS.wechatMax).nullish(),
  team:      z.enum(GALA_TEAM_VALUES as [string, ...string[]]).nullish(),
  memberId:  optionalMemberId,
  guests:    z.array(z.object({
    firstName: name, lastName: name, memberId: optionalMemberId,
    // 'under5' is never sent: those children need no ticket
    ageGroup: z.enum(GALA_TICKET_AGES).optional(),
    email: z.string().trim().max(GALA_LIMITS.emailMax).email().or(z.literal('')).nullish(),
  })).max(20),
  removeGuests: z.array(z.object({
    orderId:  z.string().regex(/^GALA-[A-Z0-9]{8}$/),
    position: z.number().int().min(0).max(100),
  })).max(50).optional(),
  // whole cents only, never negative
  donation:  z.number().min(0).max(GALA_LIMITS.donationMax)
               .refine(n => Math.round(n * 100) === n * 100, 'Use dollars and cents'),
})

/** Body → CartSchema, or a 400 response. */
export async function parseCart(req: Request) {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return { error: NextResponse.json({ ok: false, error: 'Invalid request body', errorZh: '请求格式有误，请刷新后重试。' }, { status: 400 }) }
  }
  const parsed = CartSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          error:   'Please check the form: every name is required, the email must be valid, and the contribution must be $0–$10,000.',
          errorZh: '请检查表格：姓名均为必填，邮箱格式需正确，捐款金额需在 $0–$10,000 之间。',
          details: parsed.error.flatten(),
        },
        { status: 400 }),
    }
  }
  return { data: parsed.data }
}

/**
 * withApiHandler, plus GalaError → { ok:false, error, errorZh, code } so the
 * page can show the message in the visitor's language and branch on `code`
 * ('full', 'closed', 'in_checkout', …) instead of message text.
 */
export function withGala<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return withApiHandler(async (...args: Args) => {
    try {
      return await handler(...args)
    } catch (err) {
      if (err instanceof GalaError) {
        return NextResponse.json(
          { ok: false, error: err.message, errorZh: err.zh, code: err.code }, { status: err.status })
      }
      throw err
    }
  })
}
