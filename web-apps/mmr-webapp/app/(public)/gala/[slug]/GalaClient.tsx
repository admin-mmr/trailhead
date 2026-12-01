'use client'

import { useState } from 'react'
import { Loader2, PartyPopper } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { useGalaCart } from './_components/useGalaCart'
import { RegistrantSection } from './_components/RegistrantSection'
import { GuestsSection } from './_components/GuestsSection'
import { SummaryPanel } from './_components/SummaryPanel'
import { Banner, CartStatus, PaidOrders } from './_components/StatusPanels'
import { money } from './_components/fields'

// Gala registration as a cart: edit → save for later → pay → confirmation email.
// Nothing counts as registered until Stripe confirms payment (webhook).
export default function GalaClient({ slug }: { slug: string }) {
  const { lang } = useLang()
  const t = (en: string, zh: string) => (lang === 'zh' ? zh : en)
  const g = useGalaCart(slug)
  const [addingGuests, setAddingGuests] = useState(false)

  if (g.loading) {
    return <Shell><div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-brand-crimson" /></div></Shell>
  }
  if (!g.data) {
    return <Shell><Banner tone="red">{g.error?.message ?? t('Registration not found.', '找不到此活动。')}</Banner></Shell>
  }

  const { event: ev, cart, paidOrders, signedIn, me } = g.data
  const isPaid = paidOrders.length > 0
  const isTopUp = cart ? cart.isTopUp : isPaid
  const showForm = !isPaid || cart != null || addingGuests
  const paidGuests = paidOrders.flatMap(o => o.attendees).length - (isPaid ? 1 : 0)
  const guestRoom = Math.max(0, ev.maxGuests - (isTopUp ? paidGuests : 0))
  const guestChecks = cart && !g.dirty
    ? cart.attendees.filter(a => !a.isRegistrant).map(a => a.check) : undefined
  const title = lang === 'zh' && ev.titleZh ? ev.titleZh : ev.titleEn

  return (
    <Shell>
      <header className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl mb-4 bg-brand-crimson shadow-lg shadow-brand-crimson/30">
          <PartyPopper className="h-7 w-7 text-white" />
        </div>
        <h1 className="font-lantern text-3xl font-bold tracking-tight text-lantern-ink">{title}</h1>
        <p className="mt-2 text-lantern-ink-soft">
          {ev.eventDate} · {t('Member', '会员')} {money(ev.memberPrice)} / {t('Non-member', '非会员')} {money(ev.nonmemberPrice)}
        </p>
        <p className="mt-1 text-sm text-lantern-ink-soft">
          {ev.registrationOpen
            ? t(`Register by ${ev.registrationDeadline} · ${ev.seatsLeft} seats left`,
                `报名截止 ${ev.registrationDeadline} · 剩余 ${ev.seatsLeft} 个名额`)
            : t('Registration is closed.', '报名已截止。')}
        </p>
      </header>

      <div className="space-y-5">
        {g.notice === 'canceled' && (
          <Banner tone="amber">{t('Payment was canceled. Your registration is saved as a draft — pay whenever you are ready.',
                                  '付款已取消，报名已保存为草稿，可随时回来付款。')}</Banner>
        )}
        {g.notice === 'link_sent' && (
          <Banner tone="green">{t('Draft saved. We emailed you a link to come back and finish on any device.',
                                  '草稿已保存。我们已将继续报名的链接发到您的邮箱，可在任何设备上继续。')}</Banner>
        )}
        {g.error && (
          <Banner tone="red">
            {g.error.message}
            {g.error.code === 'full' && cart?.status !== 'waitlist' && (
              <> {' '}
                <button type="button" className="underline font-semibold" onClick={g.joinWaitlist} disabled={!!g.busy}>
                  {t('Join the waitlist (no payment now)', '加入候补名单（暂不付款）')}
                </button>
              </>
            )}
          </Banner>
        )}

        <PaidOrders t={t} orders={paidOrders} />
        <CartStatus t={t} cart={cart} onResume={g.pay} busy={!!g.busy} />

        {isPaid && !showForm && ev.registrationOpen && guestRoom > 0 && (
          <button type="button" onClick={() => setAddingGuests(true)}
            className="w-full py-3 rounded-xl border-2 border-dashed border-lantern-line text-lantern-ink font-medium
                       hover:border-brand-crimson hover:text-brand-crimson">
            {t('Add more family & friends', '追加亲属朋友')}
          </button>
        )}

        {showForm && (
          <>
            {!isTopUp && (
              <RegistrantSection t={t} lang={lang} form={g.form} update={g.update}
                signedIn={signedIn} meActive={me?.active ?? null} />
            )}
            <GuestsSection t={t} form={g.form} update={g.update} maxGuests={guestRoom}
              checks={guestChecks} isTopUp={isTopUp} />
            <SummaryPanel t={t} ev={ev} form={g.form} update={g.update} cart={cart} dirty={g.dirty}
              isTopUp={isTopUp} signedIn={signedIn} meActive={me?.active ?? false} busy={g.busy}
              onSave={g.save} onPay={g.pay} onDiscard={g.discard} />
          </>
        )}
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-gradient-to-b from-lantern-blush to-lantern-blush-2 py-12">
      <div className="max-w-2xl mx-auto px-4">{children}</div>
    </main>
  )
}
