import DoneClient from './DoneClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Gala registration · MMR' }

export default function GalaDonePage({ params }: { params: { slug: string } }) {
  return <DoneClient slug={params.slug} />
}
