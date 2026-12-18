'use client'

import { CheckCircle2, Clock, AlertTriangle } from 'lucide-react'
import { priceTypeLabel, type GalaCartView, type GalaPaidOrderView } from '@/lib/gala-shared'
import { Card, money } from './fields'

type T = (en: string, zh: string) => string

export function PaidOrders(props: { t: T; orders: GalaPaidOrderView[]; isTest?: boolean }) {
  const { t, orders, isTest } = props
  if (!orders.length) return null
  const people = orders.flatMap(o => o.attendees)
  return (
    <Card>
      <div className="flex items-start gap-3">
        <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
        <div className="flex-1">
          <h2 className="text-lg font-semibold text-lantern-ink">
            {isTest ? t('Test registration done (not real, nothing charged)', '测试报名完成（不生效，未扣款）') : t('You’re registered!', '报名成功！')}
          </h2>
          <p className="text-sm text-lantern-ink-soft mb-3">
            {t(`${people.length} attending. A confirmation email was sent.`, `共 ${people.length} 人出席，确认邮件已发送。`)}
          </p>
          <ul className="text-sm space-y-1">
            {people.map((a, i) => (
              <li key={i} className="flex justify-between">
                <span>{a.firstName} {a.lastName}</span>
                <span className="text-lantern-ink-soft">{(l => t(l.en, l.zh))(priceTypeLabel(a.priceType))}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-lantern-ink-soft mt-3">
            {orders.map(o => `${o.orderId} · ${money(o.total)}`).join('  ·  ')}
          </p>
        </div>
      </div>
    </Card>
  )
}

export function CartStatus(props: { t: T; cart: GalaCartView | null; onResume: () => void; busy: boolean }) {
  const { t, cart, onResume, busy } = props
  if (cart?.status === 'waitlist') {
    return (
      <Banner tone="amber" icon={<Clock className="h-5 w-5" />}>
        {t('You are on the waitlist. No payment has been taken — we will contact you if seats open up.',
           '您已在候补名单上，尚未付款。如有空位，我们会与您联系。')}
      </Banner>
    )
  }
  if (cart?.status === 'checkout') {
    return (
      <Banner tone="amber" icon={<Clock className="h-5 w-5" />}>
        {t('A card payment for this registration was started but not finished.', '此报名有一笔未完成的刷卡付款。')}{' '}
        <button type="button" onClick={onResume} disabled={busy} className="underline font-semibold">
          {t('Continue payment', '继续付款')}
        </button>
        {' '}{t('or edit below.', '或在下方修改。')}
      </Banner>
    )
  }
  return null
}

export function Banner(props: { tone: 'amber' | 'red' | 'green'; icon?: React.ReactNode; children: React.ReactNode }) {
  const tones = {
    amber: 'bg-amber-50 border-amber-200 text-amber-900',
    red:   'bg-red-50 border-red-200 text-red-800',
    green: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  }
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${tones[props.tone]}`} role="status">
      {props.icon ?? <AlertTriangle className="h-5 w-5 shrink-0" />}
      <div>{props.children}</div>
    </div>
  )
}
