'use client'

import type { GalaStats } from '@/lib/db/gala/admin'

type T = (en: string, zh: string) => string
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

function Tile(props: { label: string; value: string; sub?: string; tone?: 'default' | 'amber' | 'muted' }) {
  const tone = props.tone === 'amber' ? 'border-amber-300 bg-amber-50' : props.tone === 'muted' ? 'bg-gray-50' : 'bg-white'
  return (
    <div className={`rounded-xl border border-lantern-line p-4 ${tone}`}>
      <div className="text-xs text-lantern-ink-soft">{props.label}</div>
      <div className="text-2xl font-bold text-lantern-ink tabular-nums mt-1">{props.value}</div>
      {props.sub && <div className="text-xs text-lantern-ink-soft mt-1">{props.sub}</div>}
    </div>
  )
}

export function StatsTiles(props: { t: T; stats: GalaStats; capacity: number; isTest: boolean }) {
  const { t, stats: s, capacity, isTest } = props
  const p = s.pending
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <Tile label={t('Registered (paid)', '已报名（已付款）')} value={`${s.paidPeople}`}
        sub={t(`${s.paidMembers} members · ${s.paidNonmembers} non-members · ${s.paidYouth} youth · ${s.paidOrders} orders`,
               `会员 ${s.paidMembers} · 非会员 ${s.paidNonmembers} · 青少年 ${s.paidYouth} · ${s.paidOrders} 单`)} />
      <Tile label={t('Seats taken', '已占名额')} value={`${s.seatsTaken} / ${capacity}`}
        sub={t('paid + payment pages open now', '已付款 + 正在付款')} />
      <Tile tone={isTest ? 'muted' : 'default'}
        label={isTest ? t('Simulated total (no money)', '模拟金额（未收款）') : t('Collected', '已收款')}
        value={usd(s.ticketRevenue + s.donations - s.refunded)}
        sub={t(`tickets ${usd(s.ticketRevenue)} · donations ${usd(s.donations)}`
               + (s.refunded || s.refundFees ? ` · refunded −${usd(s.refunded)} (fees kept ${usd(s.refundFees)})` : ''),
               `票款 ${usd(s.ticketRevenue)} · 捐款 ${usd(s.donations)}`
               + (s.refunded || s.refundFees ? ` · 已退款 −${usd(s.refunded)}（保留手续费 ${usd(s.refundFees)}）` : ''))} />
      <Tile tone={p.draft.orders + p.checkout.orders ? 'amber' : 'default'}
        label={t('Not paid yet', '未付款')} value={`${p.draft.people + p.checkout.people}`}
        sub={t(`${p.draft.orders + p.checkout.orders} drafts · ${p.waitlist.people} waitlist · ${p.expired.people} expired`
               + (p.paidElsewhere.orders ? ` · ${p.paidElsewhere.orders} abandoned (paid on another order, not counted)` : ''),
               `${p.draft.orders + p.checkout.orders} 份草稿 · 候补 ${p.waitlist.people} 人 · 过期 ${p.expired.people} 人`
               + (p.paidElsewhere.orders ? ` · ${p.paidElsewhere.orders} 份已在另一单付款（不计入）` : ''))} />
    </div>
  )
}
