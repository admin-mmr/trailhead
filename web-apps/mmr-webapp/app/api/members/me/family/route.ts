// GET  /api/members/me/family — the session member's family (names, IDs, district) + whether they can add.
// POST /api/members/me/family { firstName, lastName, email, district? } — add a person to THAT family.
// The family is always the SESSION member's own FamilyID; nothing in the body
// can name another family. Rules + guards: lib/db/family-self.ts.
import { NextResponse } from 'next/server'
import { requireActiveMember, requireSession } from '@/lib/auth/session'
import { withApiHandler } from '@/lib/api-handler'
import { addFamilyMember, getMyFamily, type AddFamilyError } from '@/lib/db/family-self'
import { validateAddFamily } from '@/lib/family-shared'
import { notifyFamilyRosterChange } from '@/lib/notifications/family'
import { allow } from '@/lib/rate-limit'
import { trackException } from '@/lib/telemetry'

export const dynamic = 'force-dynamic'

const MESSAGES: Record<AddFamilyError | 'invalid' | 'rate_limited', { en: string; zh: string; status: number }> = {
  invalid:           { status: 400, en: 'Please check the highlighted fields.', zh: '请检查标红的栏位。' },
  not_family:        { status: 403, en: 'Only family memberships can add family members. To switch, renew as a Family membership.', zh: '只有家庭会员可以添加家人。如需升级，请续费为家庭会员。' },
  not_active:        { status: 403, en: 'Your membership is not active. Please renew first.', zh: '您的会员资格未生效，请先续费。' },
  full:              { status: 409, en: 'Your family membership already has 4 people, the most it covers.', zh: '您的家庭会员已有 4 人，已达上限。' },
  already_in_family: { status: 409, en: 'This person is already in your family membership.', zh: '此人已在您的家庭会员中。' },
  other_family:      { status: 409, en: 'This email already belongs to another family membership. Please write to admin@mmrunners.org.', zh: '该邮箱已属于另一个家庭会员，请联系 admin@mmrunners.org。' },
  contact_admin:     { status: 409, en: 'This email already has a member record we can’t move automatically. Please write to admin@mmrunners.org.', zh: '该邮箱已有会员记录，无法自动加入，请联系 admin@mmrunners.org。' },
  rate_limited:      { status: 429, en: 'Too many tries — please wait a few minutes.', zh: '操作过于频繁，请稍后再试。' },
}

const fail = (code: keyof typeof MESSAGES, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, code, error: MESSAGES[code].en, errorZh: MESSAGES[code].zh, ...extra }, { status: MESSAGES[code].status })

export const GET = withApiHandler(async () => {
  const session = await requireSession()
  return NextResponse.json({ ok: true, data: await getMyFamily(session.memberId) })
})

export const POST = withApiHandler(async (req: Request) => {
  const session = await requireActiveMember()
  if (!allow(`family-add:${session.memberId}`, 10, 60 * 60_000)) return fail('rate_limited')
  const body = await req.json().catch(() => null)
  const { value, errors } = validateAddFamily(body ?? {})
  if (Object.keys(errors).length) return fail('invalid', { fields: errors })

  const res = await addFamilyMember(session.memberId, value)
  if (!res.ok) return fail(res.code)

  // Everyone in the family — the new person included — gets the roster with
  // member IDs. A mail failure must not undo a completed add.
  const family = await getMyFamily(session.memberId)
  if (family.familyId) {
    await notifyFamilyRosterChange({ familyId: family.familyId, addedMemberIds: [res.memberId] })
      .catch(err => trackException(err, { area: 'family_add_self' }))
  }
  return NextResponse.json({ ok: true, data: { memberId: res.memberId, mode: res.mode, family } })
})
