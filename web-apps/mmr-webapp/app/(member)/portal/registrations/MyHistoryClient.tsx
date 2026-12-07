'use client'

import Link from 'next/link'
import { Ticket, BadgeCheck, Heart } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import type { MyEventRegistration, MyPayment } from '@/lib/db/my-history'
import type { OpenRegistration } from '@/lib/db/gala/listing'
import { myEventStatus } from '@/lib/my-event-status'
import { MembershipNow, OpenEventRow, PaymentRow, RegistrationRow, Section, Sub, todayInNY, type Membership } from './_components/rows'

/** Upcoming = event day is today or later (NY calendar). */
export function splitByDate<T extends { eventDate: string }>(items: T[], today: string) {
  return {
    upcoming: items.filter(i => i.eventDate >= today).reverse(), // soonest first
    past:     items.filter(i => i.eventDate < today),           // newest first
  }
}

export default function MyHistoryClient({
  membership, registrations, payments, openEvents = [],
}: {
  membership: Membership | null
  registrations: MyEventRegistration[] | null
  payments: MyPayment[] | null
  /** events taking registrations now (real, published, before the close) */
  openEvents?: OpenRegistration[]
}) {
  const { lang } = useLang()
  const t = (en: string, zh: string) => (lang === 'zh' ? zh : en)
  const today = todayInNY()
  const regs = splitByDate(registrations ?? [], today)
  // Open events the member holds nothing live for (a cancelled one counts) → "Register".
  // Ones they're already in show below under Upcoming with their status.
  const toJoin = registrations == null ? [] : openEvents.filter(e => myEventStatus(e.slug, registrations) === 'none')
  const membershipPays = (payments ?? []).filter(p => p.category === 'membership')
  const donations = (payments ?? []).filter(p => p.category === 'donation')
  const loadFailed = (
    <p className="text-sm text-red-700">{t('Could not load this right now — please refresh.', '暂时无法加载，请刷新页面。')}</p>
  )

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">{t('My registrations & payments', '我的报名与付款')}</h1>

      <Section icon={<Ticket className="h-5 w-5 text-brand-crimson" />} title={t('Event registrations', '活动报名')}>
        {registrations == null ? loadFailed : (
          <>
            {toJoin.length > 0 && (
              <Sub title={t('Open for registration', '正在报名')}>
                {toJoin.map(e => <OpenEventRow key={e.slug} e={e} t={t} lang={lang} />)}
              </Sub>
            )}
            <Sub title={t('Upcoming', '即将到来')}>
              {regs.upcoming.length === 0
                ? <p className="text-sm text-gray-500">{t('No upcoming event registrations.', '暂无即将到来的活动报名。')}</p>
                : regs.upcoming.map(r => <RegistrationRow key={r.orderId} r={r} upcoming t={t} lang={lang} />)}
            </Sub>
            {regs.past.length > 0 && (
              <Sub title={t('Past', '过往')}>
                {regs.past.map(r => <RegistrationRow key={r.orderId} r={r} upcoming={false} t={t} lang={lang} />)}
              </Sub>
            )}
          </>
        )}
      </Section>

      <Section icon={<BadgeCheck className="h-5 w-5 text-brand-navy" />} title={t('Membership', '会员')}>
        <Sub title={t('Current', '当前')}>
          <MembershipNow m={membership} t={t} lang={lang} />
        </Sub>
        <Sub title={t('Payment history', '付款记录')}>
          {payments == null ? loadFailed
            : membershipPays.length === 0
              ? <p className="text-sm text-gray-500">
                  {t('No membership payments under your member ID. If a family member paid for your family membership, it is recorded under theirs.',
                     '您的会员号下没有会费记录。如家庭会员由家人付款，记录在付款人名下。')}
                </p>
              : membershipPays.map(p => <PaymentRow key={p.id} p={p} t={t} lang={lang} />)}
        </Sub>
      </Section>

      {donations.length > 0 && (
        <Section icon={<Heart className="h-5 w-5 text-brand-orange" />} title={t('Donations', '捐款')}>
          {donations.map(p => <PaymentRow key={p.id} p={p} t={t} lang={lang} />)}
          <p className="text-xs text-gray-500 pt-2">
            {t('Thank you! Extra contributions made with a gala registration are included here.', '感谢支持！年会报名时的额外捐款也列在这里。')}{' '}
            <Link href="/donate" className="underline">{t('Donate again', '再次捐款')}</Link>
          </p>
        </Section>
      )}
    </div>
  )
}
