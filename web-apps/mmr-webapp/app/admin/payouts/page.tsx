import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth/session'
import { isAdmin } from '@/lib/db/admins'
import { getPayoutBreakdown, isPayoutId, listPayouts } from '@/lib/payouts/stripe'
import { isStripeTestMode } from '@/lib/stripe'
import { PayoutList } from './_components/PayoutList'
import { PayoutDetail } from './_components/PayoutDetail'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Stripe deposits · MMR admin' }

// Same guard as /admin/emails: the edge only checks "active member"; the
// admin role is checked here before Stripe or member data is read.
export default async function AdminPayoutsPage(
  { searchParams }: { searchParams: { id?: string; after?: string } },
) {
  const session = await getSession()
  if (!session) redirect('/login?from=/admin/payouts')
  if (!(await isAdmin(session.email))) notFound()

  const id = (searchParams.id ?? '').trim()
  let body: React.ReactNode
  try {
    if (id) {
      if (!isPayoutId(id)) notFound()
      const { payout, rows } = await getPayoutBreakdown(id)
      body = <PayoutDetail payout={payout} rows={rows} />
    } else {
      const { payouts, hasMore } = await listPayouts(searchParams.after)
      body = <PayoutList payouts={payouts} hasMore={hasMore} />
    }
  } catch (err) {
    // notFound()/redirect() throw control-flow errors that must propagate.
    if (err && typeof err === 'object' && 'digest' in err) throw err
    console.error('[admin/payouts]', err)
    const msg = err instanceof Error ? err.message : String(err)
    body = (
      <p className="mt-6 p-4 rounded-lg bg-red-50 text-red-800 text-sm">
        Could not load from Stripe: {msg}
      </p>
    )
  }

  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      {id && <a href="/admin/payouts" className="text-sm text-blue-700 hover:underline">← All deposits</a>}
      <h1 className="text-2xl font-bold text-gray-900 mt-1">Stripe deposits</h1>
      <p className="text-sm text-gray-600 mt-1 max-w-3xl">
        Stripe does not send each card payment to the bank separately. It bundles them into one deposit
        (a &ldquo;payout&rdquo;), after taking its fees and any refunds. Open a deposit to see every payment
        inside it — who paid and what for — so it can be matched to one line on the bank statement.
      </p>
      {isStripeTestMode() && (
        <p className="mt-3 p-3 rounded-lg bg-amber-50 text-amber-900 text-sm">
          Test-mode Stripe key — these are not real deposits.
        </p>
      )}
      {body}
    </main>
  )
}
