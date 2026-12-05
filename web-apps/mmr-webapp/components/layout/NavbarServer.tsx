import { getSession } from '@/lib/auth/session'
import Navbar from './Navbar'
import { getOpenRegistrationsCached } from '@/lib/db/gala/listing'

/**
 * Server component that fetches the session,
 * then renders the client-side Navbar with the data it needs.
 */
export default async function NavbarServer() {
  const session = await getSession()
  // "Gala 2027" pill while an event is open; a DB hiccup just hides it.
  const featured = (await getOpenRegistrationsCached().catch(() => []))[0] ?? null
  return <Navbar session={session} featured={featured} />
}
