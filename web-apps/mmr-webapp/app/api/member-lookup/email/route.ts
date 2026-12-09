// POST /api/member-lookup/email { query, ref } — "Email me my member ID".
// The SAME query is re-run server-side and `ref` (an HMAC handle from the
// search) picks the record, so the browser never sends a MemberID. The full
// ID goes only to the address on file, at most once per 10 min per member.
import { NextResponse } from 'next/server'
import { withApiHandler } from '@/lib/api-handler'
import { emailMemberLookup } from '@/lib/db/member-lookup'
import { allow, clientIp } from '@/lib/rate-limit'
import { lookupError, readQuery } from '../_shared'

export const dynamic = 'force-dynamic'

export const POST = withApiHandler(async (req: Request) => {
  if (!allow(`lookup-email:${clientIp(req)}`, 5, 10 * 60_000)) return lookupError('rate_limited', 429)
  const parsed = await readQuery(req)
  if (parsed instanceof NextResponse) return parsed
  const ref = parsed.body.ref
  if (typeof ref !== 'string' || !/^[0-9a-f]{20}$/.test(ref)) return lookupError('bad_request', 400)
  const res = await emailMemberLookup(parsed.q, ref)
  if (!res.ok) return lookupError(res.code, res.code === 'not_found' ? 404 : res.code === 'send_failed' ? 502 : 422)
  return NextResponse.json({ ok: true, sentTo: res.sentTo })
})
