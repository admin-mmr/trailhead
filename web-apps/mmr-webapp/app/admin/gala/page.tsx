import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth/session'
import { isAdmin } from '@/lib/db/admins'
import AdminGalaClient from './AdminGalaClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Gala registrations · MMR admin' }

// The edge middleware only checks "active member" for /admin; the admin role
// is checked here, server-side, before anything renders. Every API call the
// page makes re-checks with requireAdmin().
export default async function AdminGalaPage() {
  const session = await getSession()
  if (!session) redirect('/login?from=/admin/gala')
  if (!(await isAdmin(session.email))) notFound()
  return <AdminGalaClient />
}
