'use client'

import Link from 'next/link'
import { formatLongDate } from '@/lib/date'
import type { MyEventRegistration, MyPayment } from '@/lib/db/my-history'
import type { OpenRegistration } from '@/lib/db/gala/listing'
import type { MemberStatus, MembershipType } from '@/types'

type T = (en: string, zh: string) => string
export interface Membership { status: MemberStatus; expiresAt: string | null; membershipType: MembershipType }

/** Lifetime memberships run to 2126 — no renewal to show. */
const LIFETIME_AFTER = '2100-01-01'

export function todayInNY(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
}

const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`
const day = (d: string, lang: string) => formatLongDate(d, lang === 'zh' ? 'zh-CN' : 'en-US') || d

export function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="card p-6 space-y-4">
      <h2 className="flex items-center gap-2 font-bold text-gray-900">{icon}{title}</h2>
      {children}
    </section>
  )
}

export function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{title}</h3>
      <div className="divide-y divide-gray-100">{children}</div>
    </div>
  )
}

const BADGE: Record<MyEventRegistration['status'], [string, string, string]> = {
  registered: ['Registered', '已报名', 'bg-green-100 text-green-800'],
  cancelled:  ['Cancelled', '已取消', 'bg-gray-100 text-gray-600'],
  unpaid:     ['Not paid yet', '未付款', 'bg-amber-100 text-amber-800'],
  waitlist:   ['Waitlist', '候补', 'bg-blue-100 text-blue-800'],
}

export function RegistrationRow({ r, upcoming, t, lang }: { r: MyEventRegistration; upcoming: boolean; t: T; lang: string }) {
  const [en, zh, cls] = BADGE[r.status]
  const title = lang === 'zh' && r.titleZh ? r.titleZh : r.titleEn
  // Only the registrant can act on the gala page; a guest's view would show an empty form.
  const action = upcoming && r.pageVisible && r.role === 'registrant'
    ? r.status === 'unpaid' ? t('Finish & pay', '完成付款')
      : r.status === 'cancelled' ? null
      : t('View / change', '查看 / 修改')
    : null
  return (
    <div className="py-3 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium text-gray-900">{title}</p>
        <p className="text-sm text-gray-500">{day(r.eventDate, lang)}{r.venueName ? ` · ${r.venueName}` : ''}</p>
        <p className="text-sm text-gray-500">
          {r.role === 'guest'
            ? t(`Guest of ${r.registeredBy}`, `由 ${r.registeredBy} 为您报名`)
            : t(`${r.people} ${r.people === 1 ? 'person' : 'people'}`, `${r.people} 人`)}
          {r.paid ? ` · ${t('paid', '已付')} ${money(r.paid)}` : ''}
          {r.refunded ? ` · ${t('refunded', '已退')} ${money(r.refunded)}` : ''}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{t(en, zh)}</span>
        {action && (
          <Link href={`/gala/${r.slug}`} className="text-sm font-medium text-brand-orange hover:underline">{action} →</Link>
        )}
      </div>
    </div>
  )
}

/** An open event the member hasn't registered for yet. */
export function OpenEventRow({ e, t, lang }: { e: OpenRegistration; t: T; lang: string }) {
  const title = lang === 'zh' && e.titleZh ? e.titleZh : e.titleEn
  const closes = new Date(e.closesAt).toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US',
    { timeZone: 'America/New_York', month: 'short', day: 'numeric' })
  return (
    <div className="py-3 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium text-gray-900">{title}</p>
        <p className="text-sm text-gray-500">{day(e.eventDate, lang)}{e.venueName ? ` · ${e.venueName}` : ''}</p>
        <p className="text-sm text-gray-500">{t(`Registration closes ${closes}`, `${closes} 截止报名`)}</p>
      </div>
      <div className="flex items-center gap-3">
        <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-gray-100 text-gray-600">{t('Not registered', '未报名')}</span>
        <Link href={`/gala/${e.slug}`} className="text-sm font-medium text-brand-orange hover:underline">{t('Register', '报名')} →</Link>
      </div>
    </div>
  )
}

export function PaymentRow({ p, t, lang }: { p: MyPayment; t: T; lang: string }) {
  const label: Record<string, [string, string]> = {
    'Individual Membership': ['Individual membership', '个人会员'],
    'Family Membership':     ['Family membership', '家庭会员'],
    'Family Upgrade':        ['Family upgrade', '升级家庭会员'],
    'Donation':              ['Donation', '捐款'],
  }
  const [en, zh] = label[p.type] ?? [p.type, p.type]
  return (
    <div className="py-2.5 flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-gray-900">{t(en, zh)}</p>
        <p className="text-xs text-gray-500">{day(p.date, lang)}{p.method ? ` · ${p.method}` : ''}</p>
      </div>
      <p className="font-semibold text-gray-900">{money(p.amount)}</p>
    </div>
  )
}

export function MembershipNow({ m, t, lang }: { m: Membership | null; t: T; lang: string }) {
  if (!m) return <p className="text-sm text-gray-500">{t('Membership details are unavailable right now.', '暂时无法显示会员信息。')}</p>
  const exp = m.expiresAt ? m.expiresAt.slice(0, 10) : null
  const lifetime = exp != null && exp >= LIFETIME_AFTER
  const active = m.status === 'active'
  const type = m.membershipType === 'family' ? t('Family', '家庭') : t('Individual', '个人')
  return (
    <div className="py-2 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-gray-900">
          {lifetime ? t('Lifetime member', '终身会员') : `${type} · ${active ? t('Active', '有效') : t('Not active', '已失效')}`}
        </p>
        {exp && !lifetime && (
          <p className="text-sm text-gray-500">
            {active ? t(`Valid through ${day(exp, lang)}`, `有效期至 ${day(exp, lang)}`)
                    : t(`Expired ${day(exp, lang)}`, `已于 ${day(exp, lang)} 到期`)}
          </p>
        )}
      </div>
      {!lifetime && (
        <Link href="/join" className="text-sm font-medium text-brand-orange hover:underline">
          {active ? t('Renew early', '提前续费') : t('Renew now', '立即续费')} →
        </Link>
      )}
    </div>
  )
}
