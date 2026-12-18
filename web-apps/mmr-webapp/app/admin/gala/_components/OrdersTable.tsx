'use client'

import { Fragment, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Download } from 'lucide-react'
import type { AdminOrder } from '@/lib/db/gala/admin'
import { formatNY } from '@/lib/gala-time'
import { priceTypeLabel } from '@/lib/gala-shared'

type T = (en: string, zh: string) => string
type Filter = 'all' | 'paid' | 'unpaid' | 'waitlist' | 'expired' | 'cancelled'

/** What the admin sees for an order's state. A lapsed checkout reads as an unpaid draft. */
function statusOf(o: AdminOrder, t: T): { label: string; cls: string } {
  // An abandoned first attempt by someone who then paid on another order.
  if (o.paidElsewhere && (o.status === 'draft' || o.status === 'checkout')) {
    return { label: t(`Not needed — paid on ${o.paidElsewhere}`, `无需处理 — 已在 ${o.paidElsewhere} 付款`), cls: 'bg-gray-100 text-gray-500' }
  }
  switch (o.status) {
    case 'paid':      return { label: t('Paid', '已付款'), cls: 'bg-emerald-50 text-emerald-700' }
    case 'checkout':  return o.holdLapsed
      ? { label: t('Unpaid (left payment page)', '未付款（已离开付款页）'), cls: 'bg-amber-50 text-amber-800' }
      : { label: t('Paying now', '正在付款'), cls: 'bg-sky-50 text-sky-700' }
    case 'draft':     return { label: t('Unpaid draft', '未付款草稿'), cls: 'bg-amber-50 text-amber-800' }
    case 'waitlist':  return { label: t('Waitlist', '候补'), cls: 'bg-violet-50 text-violet-700' }
    case 'expired':   return { label: t('Expired', '已过期'), cls: 'bg-gray-100 text-gray-500' }
    case 'cancelled': return { label: t('Cancelled', '已取消'), cls: 'bg-red-50 text-red-700' }
    default:          return { label: o.status, cls: 'bg-gray-100 text-gray-600' }
  }
}

function matches(o: AdminOrder, f: Filter): boolean {
  if (f === 'all') return true
  if (f === 'unpaid') return (o.status === 'draft' || o.status === 'checkout') && !o.paidElsewhere
  return o.status === f
}

const PENDING = new Set(['draft', 'checkout', 'waitlist'])

export function OrdersTable(props: {
  t: T; lang: string; slug: string; orders: AdminOrder[]
  busy: string | null
  act: (name: string, url: string, body: unknown) => Promise<void>
}) {
  const { t, lang, slug, orders, busy, act } = props
  const cancelOrder = (o: AdminOrder) => {
    const ok = window.confirm(t(
      `Cancel ${o.orderId} (${o.firstName} ${o.lastName}, not paid)?\nIts payment page is closed and it can no longer be paid. The record is kept as "Expired".`,
      `取消 ${o.orderId}（${o.firstName} ${o.lastName}，未付款）？\n付款页面会被关闭，之后不能再付款。记录保留，状态为"已过期"。`))
    if (ok) void act(`cancel-${o.orderId}`, '/cancel-order', { orderId: o.orderId })
  }
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return orders.filter(o => matches(o, filter)).filter(o => !needle || [
      o.orderId, o.firstName, o.lastName, o.email, o.wechatId ?? '',
      ...o.attendees.flatMap(a => [a.firstName, a.lastName, a.memberId ?? '', a.email ?? '']),
    ].some(v => v.toLowerCase().includes(needle)))
  }, [orders, filter, q])

  const count = (f: Filter) => orders.filter(o => matches(o, f)).length
  const filters: [Filter, string][] = [
    ['all', t('All', '全部')], ['paid', t('Paid', '已付款')], ['unpaid', t('Unpaid', '未付款')],
    ['waitlist', t('Waitlist', '候补')], ['expired', t('Expired', '已过期')], ['cancelled', t('Cancelled', '已取消')],
  ]
  const toggle = (id: string) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <section className="rounded-2xl border border-lantern-line bg-white">
      <div className="p-4 flex flex-wrap items-center gap-2 border-b border-lantern-line">
        {filters.map(([f, label]) => (
          <button key={f} type="button" onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-sm ${filter === f ? 'bg-lantern-ink text-white' : 'bg-gray-100 text-lantern-ink'}`}>
            {label} <span className="opacity-70">{count(f)}</span>
          </button>
        ))}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search name, email, order, member ID', '搜索姓名、邮箱、订单号、会员号')}
          className="ml-auto w-full sm:w-72 px-3 py-1.5 border border-lantern-line rounded-xl text-sm" />
        <a href={`/api/admin/gala/${slug}/export`} className="inline-flex items-center gap-1 text-sm underline">
          <Download className="h-4 w-4" />{t('Paid attendees CSV', '导出已付款名单')}
        </a>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-lantern-ink-soft">
            <tr>
              <th className="p-3 w-6" />
              <th className="p-3">{t('Registrant', '报名人')}</th>
              <th className="p-3">{t('Status', '状态')}</th>
              <th className="p-3 text-right">{t('People', '人数')}</th>
              <th className="p-3 text-right">{t('Total', '金额')}</th>
              <th className="p-3">{t('Started', '创建')}</th>
              <th className="p-3">{t('Paid / reminded', '付款 / 提醒')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(o => {
              const st = statusOf(o, t)
              const isOpen = open.has(o.orderId)
              const total = o.total ?? o.attendees.reduce((s, a) => s + a.price, 0) + o.donation
              return (
                <Fragment key={o.orderId}>
                  <tr className="border-t border-lantern-line hover:bg-gray-50 cursor-pointer" onClick={() => toggle(o.orderId)}>
                    <td className="p-3">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                    <td className="p-3">
                      <div className="font-medium text-lantern-ink">{o.firstName} {o.lastName}
                        {o.isTopUp && <span className="ml-1 text-xs text-lantern-ink-soft">{t('(added guests)', '（追加）')}</span>}</div>
                      <div className="text-xs text-lantern-ink-soft">{o.email} · {o.orderId}</div>
                    </td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-xs ${st.cls}`}>{st.label}</span></td>
                    <td className="p-3 text-right tabular-nums">{o.attendees.length}</td>
                    <td className="p-3 text-right tabular-nums">${total.toFixed(2)}</td>
                    <td className="p-3 text-xs">{formatNY(o.createdAt, lang)}</td>
                    <td className="p-3 text-xs">
                      {o.paidAt ? formatNY(o.paidAt, lang) : o.remindedAt ? `✉ ${formatNY(o.remindedAt, lang)}` : '—'}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-gray-50">
                      <td />
                      <td colSpan={6} className="p-3">
                        <ul className="space-y-1">
                          {o.attendees.map((a, i) => (
                            <li key={i} className={`flex flex-wrap gap-x-4 ${a.cancelled ? 'opacity-60' : ''}`}>
                              <span className={`w-48 ${a.cancelled ? 'line-through' : ''}`}>{a.firstName} {a.lastName}</span>
                              {a.cancelled && <span className="text-red-700 font-medium">{t('cancelled', '已取消')}</span>}
                              <span className="text-lantern-ink-soft">{a.memberId ?? t('non-member', '非会员')}</span>
                              {a.email && <span className="text-lantern-ink-soft">{a.email}</span>}
                              <span className="text-lantern-ink-soft">{(l => t(l.en, l.zh))(priceTypeLabel(a.priceType))} ${a.price}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="text-xs text-lantern-ink-soft mt-2">
                          {[o.wechatId && `WeChat ${o.wechatId}`, o.team && `${t('Team', '分队')} ${o.team}`,
                            o.ownerMemberId && `${t('Signed in as', '登录会员')} ${o.ownerMemberId}`,
                            o.donation > 0 && `${t('Contribution', '捐款')} $${o.donation}`].filter(Boolean).join(' · ')}
                        </div>
                        {PENDING.has(o.status) && (
                          <button type="button" onClick={() => cancelOrder(o)} disabled={!!busy}
                            className="mt-3 px-3 py-1.5 rounded-lg border border-red-300 text-red-700 text-xs font-medium hover:bg-red-50 disabled:opacity-50">
                            {busy === `cancel-${o.orderId}` ? t('Cancelling…', '取消中…') : t('Cancel this unpaid registration', '取消此未付款报名')}
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {!shown.length && (
              <tr><td colSpan={7} className="p-6 text-center text-lantern-ink-soft">{t('No registrations here yet.', '暂无报名。')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
