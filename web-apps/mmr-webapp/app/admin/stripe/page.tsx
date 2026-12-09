import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth/session'
import { isAdmin } from '@/lib/db/admins'
import StripeReconcileClient from './StripeReconcileClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Stripe reconciliation · MMR admin' }

// Same guard as /admin/gala: the edge only checks "active member"; the admin
// role is checked here, and the API re-checks with requireAdmin().
export default async function AdminStripePage() {
  const session = await getSession()
  if (!session) redirect('/login?from=/admin/stripe')
  if (!(await isAdmin(session.email))) notFound()
  return <StripeReconcileClient />
}
