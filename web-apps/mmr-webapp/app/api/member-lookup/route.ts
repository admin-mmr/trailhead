// POST /api/member-lookup { query } — public "Find my member ID" search.
// Returns up to 5 MASKED matches (lib/member-lookup-shared.ts explains why):
// a typed name never yields a full ID, a typed ID never yields a full name.
// Per-IP rate limit slows roster scraping; it is per instance, not a guarantee.
import { NextResponse } from 'next/server'
import { withApiHandler } from '@/lib/api-handler'
import { searchMemberLookup } from '@/lib/db/member-lookup'
import { allow, clientIp } from '@/lib/rate-limit'
import { lookupError, readQuery } from './_shared'

export const dynamic = 'force-dynamic'

export const POST = withApiHandler(async (req: Request) => {
  if (!allow(`lookup-search:${clientIp(req)}`, 20, 10 * 60_000)) return lookupError('rate_limited', 429)
  const parsed = await readQuery(req)
  if (parsed instanceof NextResponse) return parsed
  const matches = await searchMemberLookup(parsed.q)
  return NextResponse.json({ ok: true, matches })
})
