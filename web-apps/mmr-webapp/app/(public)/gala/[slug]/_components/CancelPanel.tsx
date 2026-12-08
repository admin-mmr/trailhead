'use client'

import type { GalaPaidOrderView, GalaRefundView } from '@/lib/gala-shared'
import { formatNY } from '@/lib/gala-time'
import { Card, money } from './fields'

type T = (en: string, zh: string) => string

/**
 * Paid registration: the no-refund note (decided 12-07 — nothing can be
 * cancelled, guests can only be replaced in "Change guests"), plus the history
 * of any refunds made before that.
 */
export function CancelPanel(props: {
  t: T; lang: string; orders: GalaPaidOrderView[]; refunds: GalaRefundView[]
}) {
  const { t, lang, orders, refunds } = props
  if (!orders.length) return null

  return (
    <Card>
      <p className="text-sm text-lantern-ink-soft">
        {t('We don’t issue refunds, so a paid registration can’t be cancelled. You can still add guests or change a guest to someone else (“Change guests”).',
           '本活动不接受退款，已付款的报名无法取消。您仍可追加来宾，或将来宾更换为其他人（点“修改来宾”）。')}
      </p>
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
