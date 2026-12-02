import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth/session'
import { isAdmin } from '@/lib/db/admins'
import { searchEmailLog, EMAIL_LOG_LIMIT, type EmailLogRow } from '@/lib/db/email-log'
import { utcToNewYork } from '@/lib/email-log-format'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Emails sent · MMR admin' }

// Same guard as /admin/gala: the edge only checks "active member"; the admin
// role is checked here before any member data is read.
export default async function AdminEmailsPage({ searchParams }: { searchParams: { q?: string } }) {
  const session = await getSession()
  if (!session) redirect('/login?from=/admin/emails')
  if (!(await isAdmin(session.email))) notFound()

  const q = (searchParams.q ?? '').trim()
  const { rows, member } = await searchEmailLog(q)

  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900">Emails sent</h1>
      <p className="text-sm text-gray-600 mt-1">
        Every email the website sends — what, to whom, when, and whether it went out.
        Subjects only; message bodies are not stored. Emails sent from the Flask admin are not listed yet.
      </p>

      <form method="get" className="mt-5 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Member ID (A0001) or email address"
          className="flex-1 max-w-md px-3 py-2 border border-gray-300 rounded-lg text-sm" />
        <button className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-semibold">Search</button>
        {q && <a href="/admin/emails" className="px-3 py-2 text-sm text-gray-600 hover:underline">Clear</a>}
      </form>

      <p className="text-sm text-gray-700 mt-4">
        {q
          ? member
            ? <>Showing emails for <strong>{member.name || member.memberId}</strong> ({member.memberId}{member.email ? `, ${member.email}` : ''}).</>
            : <>No member matches <strong>{q}</strong>; showing emails sent to that address.</>
          : <>Latest {EMAIL_LOG_LIMIT} emails.</>}
        {' '}{rows.length} found{rows.length === EMAIL_LOG_LIMIT ? ' (limit reached)' : ''}.
      </p>

      <div className="mt-3 overflow-x-auto border border-gray-200 rounded-xl">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-3 py-2 font-medium">When (New York)</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">To</th>
              <th className="px-3 py-2 font-medium">Subject</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-500">No emails logged.</td></tr>
            )}
            {rows.map((r, i) => <Row key={i} r={r} showMember={!member} />)}
          </tbody>
        </table>
      </div>
    </main>
  )
}

const STATUS_STYLE: Record<EmailLogRow['status'], string> = {
  sent:    'bg-green-100 text-green-800',
  failed:  'bg-red-100 text-red-800',
  skipped: 'bg-gray-100 text-gray-700',
}

function Row({ r, showMember }: { r: EmailLogRow; showMember: boolean }) {
  return (
    <tr className="border-t border-gray-100 align-top">
      <td className="px-3 py-2 whitespace-nowrap text-gray-700">{utcToNewYork(r.sentAtUtc)}</td>
      <td className="px-3 py-2">
        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[r.status] ?? ''}`}>{r.status}</span>
        {r.provider && (
          <p className="text-xs text-gray-500 mt-1" title={r.providerMessageId ?? undefined}>
            via {r.provider === 'acs' ? 'Azure' : r.provider === 'gas' ? 'Apps Script' : r.provider}
          </p>
        )}
        {r.error && <p className="text-xs text-red-700 mt-1 max-w-xs break-words">{r.error}</p>}
      </td>
      <td className="px-3 py-2 text-gray-700">{r.emailType}{r.stage ? ` · ${r.stage}` : ''}</td>
      <td className="px-3 py-2 text-gray-700">
        {r.recipient}
        {showMember && r.memberId && (
          <a href={`/admin/emails?q=${encodeURIComponent(r.memberId)}`} className="block text-xs text-blue-700 hover:underline">
            {r.memberId}{r.memberName ? ` · ${r.memberName}` : ''}
          </a>
        )}
      </td>
      <td className="px-3 py-2 text-gray-900">{r.subject ?? '—'}</td>
    </tr>
  )
}
