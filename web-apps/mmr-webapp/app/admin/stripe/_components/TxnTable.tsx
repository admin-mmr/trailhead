'use client'

import { centsToUsd as usd, type ReconReport } from '@/lib/stripe-reconcile-shared'

type T = (en: string, zh: string) => string

const nyDate = (unix: number) =>
  new Date(unix * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// One row per Stripe payment/refund, with what it was booked as in our DB.
export function TxnTable({ t, r }: { t: T; r: ReconReport }) {
  return (
    <section className="rounded-2xl border border-lantern-line bg-white p-5 overflow-x-auto">
      <h3 className="font-semibold text-lantern-ink mb-3">{t('Transactions', '交易明细')} ({r.rows.length})</h3>
      {r.rows.length === 0 ? (
        <p className="text-sm text-lantern-ink-soft">{t('No Stripe payments in this range.', '该时段没有 Stripe 收款。')}</p>
      ) : (
        <table className="w-full text-sm tabular-nums">
          <thead className="text-xs text-lantern-ink-soft text-left">
            <tr>
              <th className="py-1">{t('Date', '日期')}</th>
              <th className="text-right">{t('Gross', '金额')}</th>
              <th className="text-right">{t('Fee', '手续费')}</th>
              <th className="text-right">{t('Net', '净额')}</th>
              <th className="pl-4">{t('Booked as', '入账为')}</th>
              <th>{t('Stripe status', 'Stripe 状态')}</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map(row => (
              <tr key={row.txn.id} className={`border-t border-lantern-line align-top ${row.issue ? 'bg-amber-50' : ''}`}>
                <td className="py-2 whitespace-nowrap">{nyDate(row.txn.created)}</td>
                <td className="text-right">{usd(row.txn.amountCents)}</td>
                <td className="text-right">{usd(row.txn.feeCents)}</td>
                <td className="text-right">{usd(row.txn.netCents)}</td>
                <td className="pl-4">
                  {row.kind === 'refund' && <div>{t('Refund', '退款')}{row.galaOrderId ? ` · ${t('gala order', '年会订单')} ${row.galaOrderId}` : ''}</div>}
                  {row.lines.map((l, i) => (
                    <div key={i}>
                      {l.paymentType} {usd(l.amountCents)}
                      <span className="text-lantern-ink-soft"> · {t('fee', '手续费')} {usd(l.feeCents)} · {l.memberName ?? l.memberId ?? t('anonymous', '匿名')}{l.memberId && l.memberName ? ` (${l.memberId})` : ''}</span>
                    </div>
                  ))}
                  {row.galaOrderId && row.kind === 'payment' && (
                    <div className="text-xs text-lantern-ink-soft">{t('gala order', '年会订单')} {row.galaOrderId} · {row.eventSlug}</div>
                  )}
                  {row.issue === 'unbooked' && <div className="text-amber-900 font-medium">{t('Not booked', '未入账')}</div>}
                </td>
                <td className="whitespace-nowrap">
                  {row.txn.status === 'pending'
                    ? <span className="text-lantern-ink-soft">{t('pending until', '待到账')} {new Date(row.txn.availableOn * 1000).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })}</span>
                    : t('available', '已到账')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
