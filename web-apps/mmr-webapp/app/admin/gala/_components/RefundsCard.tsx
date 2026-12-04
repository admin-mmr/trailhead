'use client'

import { formatNY } from '@/lib/gala-time'
import type { AdminEventPayload } from '@/lib/gala/admin-payload'

type T = (en: string, zh: string) => string
type Act = (name: string, url: string, body: unknown, method?: string) => Promise<void>
type Refund = AdminEventPayload['refunds'][number]

const STATUS: Record<Refund['status'], [string, string, string]> = {
  succeeded: ['Refunded',            '已退款',         'bg-emerald-50 text-emerald-700'],
  pending:   ['Sending to Stripe',   '正在提交 Stripe', 'bg-sky-50 text-sky-700'],
  failed:    ['FAILED — retry',      '失败——请重试',    'bg-red-50 text-red-700'],
  simulated: ['Simulated (test)',    '模拟（测试）',    'bg-gray-100 text-gray-600'],
  none:      ['No refund (≤ fee)',   '无退款（不超过手续费）', 'bg-gray-100 text-gray-600'],
}

/** Every cancellation's refund, newest first. A failed one has a Retry button. */
export function RefundsCard(props: { t: T; lang: string; refunds: Refund[]; busy: string | null; act: Act }) {
  const { t, lang, refunds, busy, act } = props
  if (!refunds.length) return null
  return (
    <section className="rounded-2xl border border-lantern-line bg-white p-5">
      <h3 className="font-semibold text-lantern-ink mb-1">{t('Cancellations & refunds', '取消与退款')} ({refunds.length})</h3>
      <p className="text-xs text-lantern-ink-soft mb-3">
        {t('Seats are freed at cancellation. Refund = tickets − $5 fee; the extra contribution is kept.',
           '取消时即释放名额。退款 = 门票 − $5 手续费；额外捐款不退。')}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-lantern-ink-soft">
            <tr>
              <th className="py-1 pr-3">{t('When', '时间')}</th><th className="pr-3">{t('Order', '订单')}</th>
              <th className="pr-3">{t('What', '内容')}</th><th className="pr-3 text-right">{t('Tickets', '门票')}</th>
              <th className="pr-3 text-right">{t('Fee', '手续费')}</th><th className="pr-3 text-right">{t('Refund', '退款')}</th>
              <th>{t('Status', '状态')}</th>
            </tr>
          </thead>
          <tbody>
            {refunds.map(r => {
              const [en, zh, cls] = STATUS[r.status]
              return (
                <tr key={r.id} className="border-t border-lantern-line align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{formatNY(r.createdAt, lang)}</td>
                  <td className="pr-3 font-mono text-xs">{r.orderId}</td>
                  <td className="pr-3">
                    {r.kind === 'cancel_all' ? t('Whole registration', '整单取消') : t('Guests removed', '取消部分来宾')} · {r.people}
                  </td>
                  <td className="pr-3 text-right tabular-nums">${r.gross.toFixed(2)}</td>
                  <td className="pr-3 text-right tabular-nums">${r.fee.toFixed(2)}</td>
                  <td className="pr-3 text-right tabular-nums font-semibold">${r.amount.toFixed(2)}</td>
                  <td>
                    <span className={`inline-block text-xs px-2 py-0.5 rounded-full ${cls}`}>{t(en, zh)}</span>
                    {r.status === 'failed' && (
                      <>
                        <button type="button" disabled={!!busy} className="ml-2 underline text-xs disabled:opacity-40"
                          onClick={() => act(`retry-${r.id}`, '/refund-retry', { id: r.id })}>{t('Retry', '重试')}</button>
                        {r.error && <div className="text-xs text-red-700 mt-1">{r.error}</div>}
                      </>
                    )}
                    {r.stripeRefundId && <div className="text-xs text-lantern-ink-soft font-mono mt-1">{r.stripeRefundId}</div>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
