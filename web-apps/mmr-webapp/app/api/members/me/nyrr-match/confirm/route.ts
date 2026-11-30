import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireActiveMember } from '@/lib/auth/session'
import { withApiHandler } from '@/lib/api-handler'
import { httpError } from '@/lib/http-error'
import { getMemberById, updateMemberProfile } from '@/lib/db/members'
import { findRunnerCandidates } from '@/lib/db/nyrr-results'
import {
  impliedBirthYear,
  linkRunnerFromEvent,
  raceMatchQuerySchema,
} from '@/lib/db/nyrr-race-match'

export const dynamic = 'force-dynamic'

const confirmSchema = z.object({
  runnerId: z.number().int().positive(),
  query: raceMatchQuerySchema,
})

/**
 * POST /api/members/me/nyrr-match/confirm   body: { runnerId, query }
 *
 * Links the one runner row the member said "that's me" to. `runnerId` is
 * untrusted: linkRunnerFromEvent() re-runs the lookup with `query` and only
 * writes when it resolves to that exact row (409 otherwise).
 *
 * Then records what the confirmed row proves — NYRRRunnerName from the row, and
 * YearBorn (event year − age) only when the member has none — and returns the
 * name+birth-year candidates for their OTHER races, which the client confirms
 * through the existing /api/members/me/nyrr-link/confirm step.
 */
export const POST = withApiHandler(async (req: NextRequest) => {
  const session = await requireActiveMember()

  let body: unknown
  try {
    body = await req.json()
  } catch {
    throw httpError(400, 'Invalid JSON body')
  }

  const parsed = confirmSchema.safeParse(body)
  if (!parsed.success) throw httpError(400, 'Invalid confirmation')

  const match = await linkRunnerFromEvent(session.memberId, parsed.data.query, parsed.data.runnerId)
  if (!match) throw httpError(409, 'That result is no longer available to link — search again')

  const member = await getMemberById(session.memberId)
  const yearBorn = member?.yearBorn ?? impliedBirthYear(match)
  await updateMemberProfile(session.memberId, {
    nyrrRunnerName: match.runnerName,
    ...(member?.yearBorn == null && yearBorn != null ? { yearBorn } : {}),
  })

  const candidates = yearBorn == null
    ? []
    : (await findRunnerCandidates(session.memberId, {
        nyrrRunnerName: match.runnerName,
        yearBorn,
        memberGender: member?.gender ?? null,
      })).filter(c => c.id !== match.id)

  return NextResponse.json({ ok: true, data: { linked: match, candidates } })
})
