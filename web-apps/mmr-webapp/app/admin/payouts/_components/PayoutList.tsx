import { formatCents, type PayoutSummary } from '@/lib/payouts/breakdown'

export const PAYOUT_STATUS_STYLE: Record<string, string> = {
  paid:       'bg-green-100 text-green-800',
  in_transit: 'bg-blue-100 text-blue-800',
  pending:    'bg-blue-100 text-blue-800',
  failed:     'bg-red-100 text-red-800',
  canceled:   'bg-gray-100 text-gray-700',
}
export const PAYOUT_STATUS_LABEL: Record<string, string> = {
  paid: 'In bank', in_transit: 'On the way', pending: 'On the way', failed: 'Failed', canceled: 'Cancelled',
}

export function PayoutStatus({ status }: { status: string }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${PAYOUT_STATUS_STYLE[status] ?? 'bg-gray-100'}`}>
      {PAYOUT_STATUS_LABEL[status] ?? status}
    </span>
  )
}

export function PayoutList({ payouts, hasMore }: { payouts: PayoutSummary[]; hasMore: boolean }) {
  const last = payouts[payouts.length - 1]
  return (
    <>
      <div className="mt-5 overflow-x-auto border border-gray-200 rounded-xl">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-3 py-2 font-medium">Arrives in bank</th>
              <th className="px-3 py-2 font-medium text-right">Deposit</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Bank account</th>
              <th className="px-3 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {payouts.length === 0 && (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-500">
                No deposits yet. Stripe sends the first one 7–14 days after the first card payment.
              </td></tr>
            )}
            {payouts.map(p => (
              <tr key={p.id} className="border-t border-gray-100 align-top">
                <td className="px-3 py-2 whitespace-nowrap text-gray-900">{p.arrivalDate}</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatCents(p.amount)}</td>
                <td className="px-3 py-2">
                  <PayoutStatus status={p.status} />
                  {!p.automatic && <span className="ml-2 text-xs text-gray-500">manual</span>}
                  {p.failureMessage && <p className="text-xs text-red-700 mt-1 max-w-xs">{p.failureMessage}</p>}
                </td>
                <td className="px-3 py-2 text-gray-700">{p.bankLabel ?? '—'}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  <a href={`/admin/payouts?id=${p.id}`} className="text-blue-700 hover:underline">What&rsquo;s inside →</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasMore && last && (
        <a href={`/admin/payouts?after=${last.id}`} className="inline-block mt-3 text-sm text-blue-700 hover:underline">
          Older deposits →
        </a>
      )}
    </>
  )
}
