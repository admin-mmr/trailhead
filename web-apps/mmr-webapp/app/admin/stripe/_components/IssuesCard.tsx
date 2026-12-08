'use client'

import { centsToUsd as usd, type ReconReport } from '@/lib/stripe-reconcile-shared'

type T = (en: string, zh: string) => string

// Everything that does not line up, with what to check first.
export function IssuesCard({ t, r }: { t: T; r: ReconReport }) {
  const flagged = r.rows.filter(row => row.issue)
  if (!flagged.length && !r.missingInStripe.length) return null
  const why = {
    unbooked: t('Stripe took the money but nothing is booked in our DB for this payment.',
                'Stripe 已收款，但数据库中没有对应记录。'),
    amount_mismatch: t('Booked amount differs from what Stripe charged.', '入账金额与 Stripe 收款金额不符。'),
    refund_unknown: t('Refund not issued from /admin/gala — refunded in the Stripe dashboard?',
                      '该退款并非通过 /admin/gala 发起 — 是否在 Stripe 后台直接退款？'),
  }
  return (
    <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 space-y-3">
      <h3 className="font-semibold text-amber-900">{t('Needs attention', '需核对')}</h3>
      <ul className="space-y-2 text-sm">
        {flagged.map(row => (
          <li key={row.txn.id} className="border-l-4 border-amber-400 pl-3">
            <div className="font-medium tabular-nums">
              {usd(row.txn.amountCents)} · {new Date(row.txn.created * 1000).toLocaleString('en-US', { timeZone: 'America/New_York' })}
              {row.issue === 'amount_mismatch' && ` · ${t('booked', '入账')} ${usd(row.bookedCents)}`}
            </div>
            <div className="text-amber-900">{row.issue && why[row.issue]}
              {row.webhookStatus && ` ${t('Webhook recorded', 'Webhook 记录')}: ${row.webhookStatus}.`}</div>
            <div className="text-xs text-lantern-ink-soft font-mono break-all">{row.txn.paymentIntentId ?? row.txn.id}</div>
          </li>
        ))}
        {r.missingInStripe.map((b, i) => (
          <li key={`${b.paymentIntentId}-${i}`} className="border-l-4 border-red-400 pl-3">
            <div className="font-medium tabular-nums">{usd(b.amountCents)} · {b.paymentType} · {b.memberName ?? b.memberId ?? '—'}</div>
            <div className="text-amber-900">{t('Booked as a Stripe payment in our DB, but Stripe has no matching charge in this range.',
                                                 '数据库记录为 Stripe 付款，但该时段 Stripe 中找不到对应收款。')}</div>
            <div className="text-xs text-lantern-ink-soft font-mono break-all">{b.paymentIntentId}</div>
          </li>
        ))}
      </ul>
    </section>
  )
}
