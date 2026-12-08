// Shared bits of the public "Find my member ID" API (POST bodies, bilingual errors).
import { NextResponse } from 'next/server'
import { LOOKUP_LIMITS, parseLookupQuery, type LookupQuery } from '@/lib/member-lookup-shared'

const MESSAGES = {
  too_short:      { en: 'Enter at least 2 letters of both your first and last name, or your member ID.', zh: '请输入名和姓（各至少 2 个字母），或您的会员号。' },
  need_two_names: { en: 'Enter both your first and last name (e.g. “Wei Chen”), or your member ID.', zh: '请同时输入名和姓（例如 “Wei Chen”），或您的会员号。' },
  bad_request:    { en: 'Invalid request.', zh: '请求无效。' },
  rate_limited:   { en: 'Too many searches — please wait a few minutes and try again.', zh: '查询次数过多，请稍等几分钟再试。' },
  not_found:      { en: 'That record could not be found — please search again.', zh: '找不到该记录，请重新查询。' },
  send_failed:    { en: 'We could not send the email right now. Please try again later or write to admin@mmrunners.org.', zh: '邮件暂时发送失败，请稍后再试或联系 admin@mmrunners.org。' },
  no_email:       { en: 'There is no email on file for this member. Please write to admin@mmrunners.org.', zh: '该会员没有登记邮箱，请联系 admin@mmrunners.org。' },
} as const
export type LookupErrorCode = keyof typeof MESSAGES

export function lookupError(code: LookupErrorCode, status: number) {
  return NextResponse.json({ ok: false, code, error: MESSAGES[code].en, errorZh: MESSAGES[code].zh }, { status })
}

/** Body → parsed query, or the error response to return. */
export async function readQuery(req: Request): Promise<{ q: LookupQuery; body: Record<string, unknown> } | NextResponse> {
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body || typeof body.query !== 'string' || body.query.length > LOOKUP_LIMITS.queryMax * 2) return lookupError('bad_request', 400)
  const q = parseLookupQuery(body.query)
  if (typeof q === 'string') return lookupError(q, 400)
  return { q, body }
}
