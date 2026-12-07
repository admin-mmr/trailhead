// /member-lookup — "Find my member ID". Public: the people who need it most
// are the ones who can't sign in. Results are masked; the full ID is emailed
// to the address on file (lib/member-lookup-shared.ts).
import MemberLookupClient from './MemberLookupClient'

export const metadata = { title: 'Find my member ID · 查询会员号 | MMR' }

export default function MemberLookupPage() {
  return <MemberLookupClient />
}
