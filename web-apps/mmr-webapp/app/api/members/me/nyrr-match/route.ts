import { NextRequest, NextResponse } from 'next/server'
import { requireActiveMember } from '@/lib/auth/session'
import { withApiHandler } from '@/lib/api-handler'
import { httpError } from '@/lib/http-error'
import {
  findRunnerInEvent,
  listMatchableEvents,
  raceMatchQuerySchema,
} from '@/lib/db/nyrr-race-match'

export const dynamic = 'force-dynamic'

/** GET /api/members/me/nyrr-match — past races with imported results, for the picker. */
export const GET = withApiHandler(async () => {
  await requireActiveMember()
  const events = await listMatchableEvents()
  return NextResponse.json({ ok: true, data: { events } })
})

/**
 * POST /api/members/me/nyrr-match   body: { eventId, bib } | { eventId, name, age }
 *
 * Looks for the caller in ONE race and reports found / not_found / ambiguous /
 * taken. Writes nothing — linking is POST /api/members/me/nyrr-match/confirm.
 * A row linked to another member is reported as 'taken' with no details, so the
 * lookup can't be used to find out which member ran which race.
 */
export const POST = withApiHandler(async (req: NextRequest) => {
  const session = await requireActiveMember()

  let body: unknown
  try {
    body = await req.json()
  } catch {
    throw httpError(400, 'Invalid JSON body')
  }

  const parsed = raceMatchQuerySchema.safeParse(body)
  if (!parsed.success) {
    throw httpError(400, 'Pick a race, then enter your bib number or your name and age on race day')
  }

  const outcome = await findRunnerInEvent(session.memberId, parsed.data)
  return NextResponse.json({ ok: true, data: outcome })
})
