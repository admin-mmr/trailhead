import { notFound } from 'next/navigation'
import { getGalaEvent } from '@/lib/db/gala'
import GalaClient from './GalaClient'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const ev = await getGalaEvent(params.slug).catch(() => null)
  return { title: ev ? `${ev.titleEn} · MMR` : 'Gala · MMR' }
}

export default async function GalaPage({ params }: { params: { slug: string } }) {
  // Unknown or draft events 404 (getGalaEvent throws a 404 GalaError).
  const ev = await getGalaEvent(params.slug).catch(() => null)
  if (!ev) notFound()
  return <GalaClient slug={ev.slug} />
}
