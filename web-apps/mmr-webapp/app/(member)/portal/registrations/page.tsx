// /portal/registrations — "My registrations & payments": every club event the
// member registered for (or is a guest on) and their membership / donation
// payments, each split into upcoming and past. Scoped to the SESSION member —
// there is no id in the URL. 'member' tier in lib/access.ts so a lapsed member
// can still see what they paid.
import { requireSession } from '@/lib/auth/session'
import { getMemberById } from '@/lib/db/members'
import { getMyEventRegistrations, getMyPayments } from '@/lib/db/my-history'
import { getOpenRegistrations } from '@/lib/db/gala/listing'
import MyHistoryClient from './MyHistoryClient'

export const metadata = { title: 'My Registrations & Payments | MMR Member Portal' }
export const dynamic = 'force-dynamic'

export default async function MyRegistrationsPage() {
  const session = await requireSession()
  // Each read degrades to "nothing to show" rather than taking the page down.
  const [member, registrations, payments, openEvents] = await Promise.all([
    getMemberById(session.memberId).catch(() => null),
    getMyEventRegistrations(session.memberId).catch(() => null),
    getMyPayments(session.memberId).catch(() => null),
    getOpenRegistrations().catch(() => []),
  ])
  return (
    <MyHistoryClient
      membership={member ? { status: member.status, expiresAt: member.expiresAt ?? null, membershipType: member.membershipType } : null}
      registrations={registrations}
      payments={payments}
      openEvents={openEvents}
    />
  )
}
