'use client'

import { useState } from 'react'
import { Loader2, PartyPopper } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { useGalaCart } from './_components/useGalaCart'
import { RegistrantSection } from './_components/RegistrantSection'
import { GuestsSection } from './_components/GuestsSection'
import { SummaryPanel } from './_components/SummaryPanel'
import { Banner, CartStatus, PaidOrders } from './_components/StatusPanels'
import { FeedbackCard, TestRunBanner } from './_components/TestRunPanels'
import { money } from './_components/fields'
import { formatNY } from '@/lib/gala-time'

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
    return <Shell><Banner tone="red">{g.error ? t(g.error.en, g.error.zh) : t('Registration not found.', '找不到此活动。')}</Banner></Shell>
  }

  const { event: ev, cart, paidOrders, signedIn, me, expiredOrder } = g.data
  const isPaid = paidOrders.length > 0
  const isTopUp = cart ? cart.isTopUp : isPaid
  // A cart may be edited/paid while registration is open, or after a SOFT close
  // if it was started before it (cart.canPay). A new one needs it open.
  const canStart = ev.registrationOpen
  const lateCheckIn = cart != null && cart.canPay && !ev.registrationOpen
  const showForm = cart != null ? cart.canPay : canStart && (!isPaid || addingGuests)
  const paidGuests = paidOrders.flatMap(o => o.attendees).length - (isPaid ? 1 : 0)
  const guestRoom = Math.max(0, ev.maxGuests - (isTopUp ? paidGuests : 0))
  const guestChecks = cart && !g.dirty
    ? cart.attendees.filter(a => !a.isRegistrant).map(a => a.check) : undefined
  const title = lang === 'zh' && ev.titleZh ? ev.titleZh : ev.titleEn

  return (
    <Shell testRun={ev.isTest}>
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
            ? t(`Register by ${formatNY(ev.closesAt, 'en')} (New York) · ${ev.seatsLeft} seats left`,
                `报名截止 ${formatNY(ev.closesAt, 'zh')}（纽约时间）· 剩余 ${ev.seatsLeft} 个名额`)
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
        {lateCheckIn && (
          <Banner tone="amber">
            {t(`Registration closed on ${formatNY(ev.closesAt, 'en')}, but you started before then — you can still finish and pay. It is not confirmed until you pay.`,
               `报名已于 ${formatNY(ev.closesAt, 'zh')} 截止，但您在截止前已开始报名，仍可完成付款。付款后才算报名成功。`)}
          </Banner>
        )}
        {expiredOrder && !cart && (
          <Banner tone="red">
            {t('Your unpaid registration expired when registration was closed. It cannot be paid any more.',
               '报名关闭时您的报名尚未付款，现已过期，无法再付款。')}
          </Banner>
        )}
        {!ev.registrationOpen && !cart && !isPaid && !expiredOrder && (
          <Banner tone="amber">{t('Registration is closed.', '报名已截止。')}</Banner>
        )}
        {ev.isTest && (
          <Banner tone="amber">
            {t('This is a test run for feedback. Fill it in like a real registration — the pay button only simulates payment. Confirmation emails are marked [TEST].',
               '这是用于收集反馈的测试版。请像真实报名一样填写——付款按钮只会模拟付款，不会扣款。确认邮件会标注 [TEST]。')}
          </Banner>
        )}
        {g.notice === 'test_paid' && (
          <Banner tone="green">{t('Simulated payment done — nothing was charged. Check your inbox for the [TEST] confirmation email, then tell us what you think below.',
                                  '模拟付款完成，未扣任何费用。请查收标注 [TEST] 的确认邮件，然后在下方告诉我们您的意见。')}</Banner>
        )}
        {g.error && (
          <Banner tone="red">
            {t(g.error.en, g.error.zh)}
            {g.error.code === 'full' && cart?.status !== 'waitlist' && (
              <> {' '}
                <button type="button" className="underline font-semibold" onClick={g.joinWaitlist} disabled={!!g.busy}>
                  {t('Join the waitlist (no payment now)', '加入候补名单（暂不付款）')}
                </button>
              </>
            )}
          </Banner>
        )}

        <PaidOrders t={t} orders={paidOrders} isTest={ev.isTest} />
        <CartStatus t={t} cart={cart} onResume={g.pay} busy={!!g.busy} />

        {isPaid && !showForm && canStart && guestRoom > 0 && (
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

        {ev.isTest && <FeedbackCard t={t} busy={g.busy === 'feedback'} send={g.sendFeedback} />}
      </div>
    </Shell>
  )
}

function Shell({ children, testRun = false }: { children: React.ReactNode; testRun?: boolean }) {
  return (
    <main className="min-h-screen bg-gradient-to-b from-lantern-blush to-lantern-blush-2 pb-12">
      {testRun && <TestRunBanner />}
      <div className="max-w-2xl mx-auto px-4 pt-12">{children}</div>
    </main>
  )
}
