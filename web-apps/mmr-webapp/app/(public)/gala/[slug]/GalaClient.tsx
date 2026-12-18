'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { useGalaCart } from './_components/useGalaCart'
import { RegistrantSection } from './_components/RegistrantSection'
import { GuestsSection } from './_components/GuestsSection'
import { SummaryPanel } from './_components/SummaryPanel'
import { Banner, CartStatus, PaidOrders } from './_components/StatusPanels'
import { FeedbackCard, TestRunBanner } from './_components/TestRunPanels'
import { EventHeader } from './_components/EventHeader'
import { CancelPanel } from './_components/CancelPanel'
import { FindRegistration } from './_components/FindRegistration'
import { useMemberChecks } from './_components/useMemberChecks'
import { money } from './_components/fields'
import { formatNY } from '@/lib/gala-time'

// Gala registration as a cart: edit → save for later → pay → confirmation email.
// Nothing counts as registered until Stripe confirms payment (webhook).
export default function GalaClient({ slug }: { slug: string }) {
  const { lang } = useLang()
  const t = (en: string, zh: string) => (lang === 'zh' ? zh : en)
  const g = useGalaCart(slug)
  const [addingGuests, setAddingGuests] = useState(false)
  // Live ID + last-name check (hooks must run before the early returns below).
  // The registrant's own ID is checked only when not signed in and not a top-up.
  const d0 = g.data
  const checkRegistrant = !!d0 && !d0.signedIn && !(d0.cart ? d0.cart.isTopUp : d0.paidOrders.length > 0)
  const live = useMemberChecks(slug, [
    ...(checkRegistrant ? [{ memberId: g.form.memberId, lastName: g.form.lastName }] : []),
    ...g.form.guests.map(x => ({ memberId: x.memberId, lastName: x.lastName })),
  ])
  const registrantCheck = checkRegistrant ? live.checks[0] : undefined
  const guestChecks = live.checks.slice(checkRegistrant ? 1 : 0)
  // Team = the member's District: once the registrant's ID + last name match,
  // fill it in once — never over a team the person already picked, and not
  // again if they clear it.
  const registrantTeam = checkRegistrant ? live.teams[0] : ''
  const { update, form: { team: currentTeam } } = g
  const autoFilled = useRef('')
  useEffect(() => {
    if (!registrantTeam || autoFilled.current === registrantTeam) return
    autoFilled.current = registrantTeam
    if (!currentTeam) update({ team: registrantTeam })
  }, [registrantTeam, currentTeam, update])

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
  // A paid registration can be edited (add and/or remove guests in one go)
  // while registration is open, or — removals only — while cancellations are.
  const canEdit = isPaid && (canStart || ev.canCancel)
  const showForm = cart != null ? cart.canPay : (canStart && !isPaid) || (canEdit && addingGuests)
  const paidGuestList = paidOrders.flatMap(o => o.attendees.filter(a => !a.isRegistrant).map(a => ({
    key: `${o.orderId}#${a.position}`, firstName: a.firstName, lastName: a.lastName, priceType: a.priceType, price: a.price,
  })))
  const removedPrices = paidGuestList.filter(p => g.form.removeGuests.includes(p.key)).map(p => p.price)
  const guestRoom = Math.max(0, ev.maxGuests - (isTopUp ? paidGuestList.length - removedPrices.length : 0))

  return (
    <Shell testRun={ev.isTest}>
      <EventHeader ev={ev} lang={lang} t={t} />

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
        {g.cancelled && (
          <Banner tone="green">
            {(g.cancelled.all ? t('Your registration is cancelled.', '您的报名已取消。') : t(`${g.cancelled.people} guest(s) changed.`, `已更换 ${g.cancelled.people} 位来宾。`))}{' '}
            {(g.cancelled.kept ?? 0) > 0 ? t(`Change saved. Thank you — the ${money(g.cancelled.kept!)} difference is kept as your donation to the club (we don’t issue refunds).`, `修改已保存。感谢您——差额 ${money(g.cancelled.kept!)} 将作为您对俱乐部的捐赠（本活动不接受退款）。`)
              : g.cancelled.refund <= 0 && g.cancelled.fee <= 0 ? t('Change saved — nothing to pay.', '修改已保存，无需付款。')
              : g.cancelled.refund <= 0 ? t('No refund is due.', '无退款。')
              : g.cancelled.status === 'simulated' ? t(`Refund of ${money(g.cancelled.refund)} simulated — nothing was charged.`, `模拟退款 ${money(g.cancelled.refund)}，未实际扣款。`)
              : g.cancelled.status === 'failed' ? t(`Your seats are released. The ${money(g.cancelled.refund)} refund could not be sent automatically — the club has been notified and will process it.`, `名额已释放。${money(g.cancelled.refund)} 退款未能自动发出，俱乐部已收到通知，会尽快处理。`)
              : t(`${money(g.cancelled.refund)} is being refunded to your card (tickets ${money(g.cancelled.gross)} − ${money(g.cancelled.fee)} fee); it usually appears in 5–10 business days. A confirmation email is on its way.`,
                  `${money(g.cancelled.refund)} 将退回原付款卡（门票 ${money(g.cancelled.gross)} − 手续费 ${money(g.cancelled.fee)}），通常 5–10 个工作日到账。确认邮件已发送。`)}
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
        <CancelPanel t={t} lang={lang} orders={paidOrders} refunds={g.data.refunds ?? []} />

        {canEdit && !showForm && (
          <button type="button" onClick={() => setAddingGuests(true)}
            className="w-full py-3 rounded-xl border-2 border-dashed border-lantern-line text-lantern-ink font-medium
                       hover:border-brand-crimson hover:text-brand-crimson">
            {t('Change guests (add or replace)', '修改来宾（追加或更换）')}
          </button>
        )}

        {showForm && (
          <>
            {!isTopUp && (
              <RegistrantSection t={t} lang={lang} form={g.form} update={g.update}
                signedIn={signedIn} meActive={me?.active ?? null} check={registrantCheck} />
            )}
            <GuestsSection t={t} form={g.form} update={g.update} maxGuests={guestRoom} youthPrice={ev.youthPrice}
              checks={guestChecks} isTopUp={isTopUp} paidGuests={isTopUp ? paidGuestList : []}
              canAdd={!isTopUp || ev.registrationOpen} signedIn={signedIn} />
            <SummaryPanel t={t} ev={ev} form={g.form} update={g.update} cart={cart} dirty={g.dirty}
              isTopUp={isTopUp} signedIn={signedIn} meActive={me?.active ?? false} busy={g.busy}
              live={{ registrant: registrantCheck, guests: guestChecks, pending: live.pending }}
              onSave={g.save} onPay={g.pay} onDiscard={g.discard} removedPrices={removedPrices} />
          </>
        )}

        {!signedIn && !isPaid && !cart && !expiredOrder && <FindRegistration slug={slug} t={t} />}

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
