import {
  formatCents, lineLabel, payoutTotals, type PayoutRow, type PayoutSummary,
} from '@/lib/payouts/breakdown'
import { PayoutStatus } from './PayoutList'

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="p-3 rounded-xl border border-gray-200">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-gray-900">{value}</p>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </div>
  )
}

export function PayoutDetail({ payout, rows }: { payout: PayoutSummary; rows: PayoutRow[] }) {
  const t = payoutTotals(rows)
  const mismatch = t.net !== payout.amount
  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <p className="text-lg text-gray-900">
          <strong className="tabular-nums">{formatCents(payout.amount)}</strong> arriving {payout.arrivalDate}
          {payout.bankLabel && <> to {payout.bankLabel}</>}
        </p>
        <PayoutStatus status={payout.status} />
        <a href={`/api/admin/payouts/${payout.id}/export`}
          className="ml-auto px-3 py-1.5 rounded-lg bg-gray-900 text-white text-sm font-semibold">
          Download CSV
        </a>
      </div>

      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Tile label="Payments received" value={formatCents(t.gross)} hint={`${t.payments} payment${t.payments === 1 ? '' : 's'}`} />
        <Tile label="Refunds" value={formatCents(t.refunds)} />
        <Tile label="Stripe fees" value={formatCents(-t.fees)} />
        <Tile label="Deposited" value={formatCents(t.net)} />
      </div>

      {mismatch && (
        <p className="mt-3 p-3 rounded-lg bg-amber-50 text-amber-900 text-sm">
          The lines add up to {formatCents(t.net)} but the deposit is {formatCents(payout.amount)}. Some lines may
          not have loaded — check this payout in the Stripe dashboard.
        </p>
      )}
      {t.unmatched > 0 && (
        <p className="mt-3 text-sm text-gray-700">
          {t.unmatched} line{t.unmatched === 1 ? '' : 's'} could not be matched to a member record (shown with the
          name on the card). Usually a refund or adjustment made directly in Stripe.
        </p>
      )}

      <div className="mt-4 overflow-x-auto border border-gray-200 rounded-xl">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">Who</th>
              <th className="px-3 py-2 font-medium">What for</th>
              <th className="px-3 py-2 font-medium text-right">Paid</th>
              <th className="px-3 py-2 font-medium text-right">Fee</th>
              <th className="px-3 py-2 font-medium text-right">Net</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">No lines in this payout.</td></tr>
            )}
            {rows.map(r => <Line key={r.balanceTxId} r={r} />)}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Line({ r }: { r: PayoutRow }) {
  const m = r.match
  return (
    <tr className={`border-t border-gray-100 align-top ${r.gross < 0 ? 'bg-red-50/40' : ''}`}>
      <td className="px-3 py-2 whitespace-nowrap text-gray-700">{r.createdUtc.slice(0, 10)}</td>
      <td className="px-3 py-2 text-gray-900">
        {m?.memberName ?? r.cardName ?? '—'}
        {m?.memberId && (
          <a href={`/admin/emails?q=${encodeURIComponent(m.memberId)}`} className="block text-xs text-blue-700 hover:underline">
            {m.memberId}
          </a>
        )}
        {!m && r.cardEmail && <p className="text-xs text-gray-500">{r.cardEmail}</p>}
      </td>
      <td className="px-3 py-2 text-gray-700">
        <span className="text-xs font-semibold text-gray-500 mr-1">{lineLabel(r.type)}</span>
        {m?.purpose ?? r.description ?? ''}
        {m?.galaSlug && (
          <a href="/admin/gala" className="block text-xs text-blue-700 hover:underline">
            {m.galaSlug} · order {m.galaOrderId}
          </a>
        )}
        {m?.testMode && <span className="ml-1 text-xs font-semibold text-amber-700">TEST</span>}
      </td>
      <td className="px-3 py-2 text-right tabular-nums">{formatCents(r.gross)}</td>
      <td className="px-3 py-2 text-right tabular-nums text-gray-500">{r.fee ? formatCents(-r.fee) : '—'}</td>
      <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCents(r.net)}</td>
    </tr>
  )
}
