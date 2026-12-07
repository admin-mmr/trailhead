import { requireSession } from '@/lib/auth/session'
import { getMemberById } from '@/lib/db/members'
import { getMyEventRegistrations, getMyPayments } from '@/lib/db/my-history'
import { getPhotoGalleryUrl } from '@/lib/db/gallery'
import { getOpenRegistrations } from '@/lib/db/gala/listing'
import { statusBySlug } from '@/lib/my-event-status'
import DashboardClient from './DashboardClient'

export const metadata = { title: 'Dashboard' }

export default async function PortalDashboard() {
  const session = await requireSession()
  const member  = await getMemberById(session.memberId)
  const [payments, mine] = member
    ? await Promise.all([
        getMyPayments(session.memberId).catch(() => []),
        getMyEventRegistrations(session.memberId).catch(() => []),
      ])
    : [[], []]

  // Config-driven; a lookup failure just hides the card.
  let galleryUrl: string | null = null
  try {
    galleryUrl = await getPhotoGalleryUrl()
  } catch {
    galleryUrl = null
  }

  // Club events taking sign-ups (gala). A lookup failure just hides the cards.
  const registrations = await getOpenRegistrations().catch(() => [])
  // The member's standing per open event → each card says registered / not paid / register.
  const eventStatus = statusBySlug(registrations.map(e => e.slug), mine)

  return <DashboardClient member={member} payments={payments} galleryUrl={galleryUrl} registrations={registrations} eventStatus={eventStatus} />
}
