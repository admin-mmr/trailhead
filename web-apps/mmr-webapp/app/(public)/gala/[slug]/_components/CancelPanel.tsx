'use client'

import { refundFor, type GalaCancelRequest, type GalaEventPublic, type GalaPaidOrderView, type GalaRefundView } from '@/lib/gala-shared'
import { formatNY } from '@/lib/gala-time'
import { Card, money } from './fields'

type T = (en: string, zh: string) => string

/**
 * Paid registration: cancel EVERYTHING (refund = tickets − $5, the extra
 * contribution is kept), plus the history of refunds. Removing some guests is
 * done in the "Change guests" form, where it nets against any guests added.
 */
export function CancelPanel(props: {
  t: T; lang: string; ev: GalaEventPublic; orders: GalaPaidOrderView[]; refunds: GalaRefundView[]
  busy: boolean; onCancel: (req: GalaCancelRequest) => Promise<void>
}) {
  const { t, lang, ev, orders, refunds, busy, onCancel } = props
  if (!orders.length || (!ev.canCancel && !refunds.length)) return null

  const people = orders.flatMap(o => o.attendees)
  const whole = refundFor(people.reduce((s, a) => s + a.price, 0))
  const cancelAll = async () => {
    const ok = window.confirm(t(
      `Cancel the WHOLE registration (${people.length} people)? Refund ${money(whole.refund)} (tickets ${money(whole.gross)} − ${money(whole.fee)} fee); any extra contribution is kept. This can't be undone.`,
      `取消整个报名（共 ${people.length} 人）？退款 ${money(whole.refund)}（门票 ${money(whole.gross)} − 手续费 ${money(whole.fee)}），额外捐款不退。此操作无法撤销。`))
    if (ok) await onCancel({ all: true })
  }

  return (
    <Card>
      {ev.canCancel && ev.cancelDeadline && people.length > 0 && (
        <>
          <p className="text-sm text-lantern-ink-soft mb-2">
            {t(`Until ${formatNY(ev.cancelDeadline, 'en')} you can remove guests (use “Change guests”) or cancel. A refund is the ticket difference minus a ${money(5)} processing fee; any extra contribution is kept as a donation.`,
               `${formatNY(ev.cancelDeadline, 'zh')} 前可删除来宾（点“修改来宾”）或取消报名。退款为门票差额减去 ${money(5)} 手续费；额外捐款不退，作为对俱乐部的捐赠。`)}
          </p>
          <button type="button" onClick={cancelAll} disabled={busy} className="text-sm text-red-700 underline disabled:opacity-40">
            {t(`Cancel the whole registration (refund ${money(whole.refund)})`, `取消整个报名（退款 ${money(whole.refund)}）`)}
          </button>
        </>
      )}
      {refunds.length > 0 && (
        <ul className="mt-3 text-xs text-lantern-ink-soft space-y-1">
          {refunds.map((r, i) => (
            <li key={i}>
              {formatNY(r.createdAt, lang)} · {t(`${r.people} removed`, `删除 ${r.people} 人`)} · {r.status === 'none'
                ? t('no refund', '无退款')
                : r.status === 'simulated' ? t(`${money(r.amount)} refund simulated (test)`, `模拟退款 ${money(r.amount)}（测试）`)
                : r.status === 'failed' ? t(`${money(r.amount)} refund delayed — the club will follow up`, `退款 ${money(r.amount)} 处理延迟，俱乐部会跟进`)
                : t(`${money(r.amount)} refunded`, `已退款 ${money(r.amount)}`)}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
