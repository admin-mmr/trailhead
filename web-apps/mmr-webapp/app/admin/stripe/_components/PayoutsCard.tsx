'use client'

import { centsToUsd as usd, type ReconReport, type ReconRow } from '@/lib/stripe-reconcile-shared'

type T = (en: string, zh: string) => string

const day = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })
const nyDate = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })

function what(t: T, row: ReconRow): string {
  if (row.kind === 'refund') return t('Refund', '退款') + (row.galaOrderId ? ` · ${row.galaOrderId}` : '')
  if (!row.lines.length) return t('Not booked', '未入账')
  const who = row.lines[0].memberName ?? row.lines[0].memberId ?? t('anonymous', '匿名')
  const types = row.lines.map(l => l.paymentType).join(' + ')
  return `${types} · ${who}${row.galaOrderId ? ` · ${row.galaOrderId}` : ''}`
}

// Stripe → bank: each payout is one deposit on the statement. Open it to see
// which memberships / gala orders it carries.
export function PayoutsCard({ t, r }: { t: T; r: ReconReport }) {
  return (
    <section className="rounded-2xl border border-lantern-line bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
        <h3 className="font-semibold text-lantern-ink">{t('Payouts to the bank', '转入银行')} ({r.payouts.length})</h3>
        {r.payouts.length > 0 && (
          <a href={`/api/admin/stripe/reconcile?from=${r.from}&to=${r.to}&format=payouts-csv`}
            className="text-sm text-lantern-ink underline">{t('Payouts CSV', '转账明细 CSV')}</a>
        )}
      </div>
      <p className="text-xs text-lantern-ink-soft mb-3">
        {t('Each payout is one deposit on the bank statement (Stripe calls some of them "automatic balance transfers"), dated by when it arrives. Match the amount and date to the statement, then open it to see the payments inside.',
           '每笔转账在银行流水上显示为一笔入账（Stripe 有时称为"自动余额转账"），按到账日期列出。先按金额和日期与银行流水核对，再展开查看其中包含的付款。')}
      </p>
      {r.payouts.length === 0 ? (
        <p className="text-sm text-lantern-ink-soft">{t('No payouts arrived in this range.', '该时段没有到账的转账。')}</p>
      ) : (
        <div className="space-y-2">
          {r.payouts.map(p => {
            const issues = p.rows.filter(x => x.issue).length
            return (
              <details key={p.id} className={`rounded-xl border ${p.gapCents || issues ? 'border-amber-300 bg-amber-50' : 'border-lantern-line'}`}>
                <summary className="cursor-pointer px-4 py-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums">
                  <span className="font-semibold text-lantern-ink">{day(p.arrivalDate)}</span>
                  <span className="text-lg font-bold text-lantern-ink">{usd(p.amountCents)}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs ${p.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : p.status === 'failed' || p.status === 'canceled' ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-700'}`}>{p.status}</span>
                  {p.itemized ? (
                    <span className="text-lantern-ink-soft">
                      {t(`${p.rows.length} items · gross ${usd(p.grossCents)} − fees ${usd(p.feeCents)}`,
                         `${p.rows.length} 笔 · 金额 ${usd(p.grossCents)} − 手续费 ${usd(p.feeCents)}`)}
                      {p.rows.some(x => x.kind === 'refund') && t(' (incl. refunds)', '（含退款）')}
                    </span>
                  ) : (
                    <span className="text-lantern-ink-soft">{t('Stripe does not itemise this payout (manual)', 'Stripe 不提供此转账明细（手动转账）')}</span>
                  )}
                  {p.gapCents !== 0 && <span className="text-amber-900 font-medium">{t(`doesn't add up by ${usd(p.gapCents)}`, `差额 ${usd(p.gapCents)}`)}</span>}
                  {issues > 0 && <span className="text-amber-900 font-medium">{t(`${issues} need attention`, `${issues} 笔需核对`)}</span>}
                </summary>
                {p.itemized && (
                  <div className="px-4 pb-3 overflow-x-auto">
                    <table className="w-full text-sm tabular-nums">
                      <thead className="text-xs text-lantern-ink-soft text-left">
                        <tr><th className="py-1">{t('Paid', '付款日')}</th><th>{t('For', '用途')}</th>
                          <th className="text-right">{t('Gross', '金额')}</th><th className="text-right">{t('Fee', '手续费')}</th>
                          <th className="text-right">{t('Net', '净额')}</th></tr>
                      </thead>
                      <tbody>
                        {p.rows.map(row => (
                          <tr key={row.txn.id} className={`border-t border-lantern-line ${row.issue ? 'text-amber-900 font-medium' : ''}`}>
                            <td className="py-1.5 whitespace-nowrap">{nyDate(row.txn.created)}</td>
                            <td>{what(t, row)}</td>
                            <td className="text-right">{usd(row.txn.amountCents)}</td>
                            <td className="text-right">{usd(row.txn.feeCents)}</td>
                            <td className="text-right">{usd(row.txn.netCents)}</td>
                          </tr>
                        ))}
                        {p.otherCents !== 0 && (
                          <tr className="border-t border-lantern-line text-lantern-ink-soft">
                            <td className="py-1.5" /><td>{t('Other Stripe charges / adjustments', '其他 Stripe 费用 / 调整')}</td>
                            <td /><td /><td className="text-right">{usd(p.otherCents)}</td>
                          </tr>
                        )}
                        <tr className="border-t-2 border-lantern-line font-semibold">
                          <td className="py-1.5" /><td>{t('Deposited', '入账')}</td><td /><td />
                          <td className="text-right">{usd(p.amountCents)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </details>
            )
          })}
        </div>
      )}
    </section>
  )
}
