'use client'

import { Loader2 } from 'lucide-react'
import { cartTotals, changeTotals, eventPrices, priceFor, type GalaCartView, type GalaEventPublic, type MemberCheck, type TicketAge } from '@/lib/gala-shared'
import type { CartForm, GuestForm } from './useGalaCart'
import { Card, Field, inputCls, money } from './fields'

export interface LiveChecks { registrant?: MemberCheck; guests: (MemberCheck | undefined)[]; pending: boolean }

/** One row's price class: the live check when we have it; while it is pending, a typed ID counts as member. */
function priceClass(memberId: string, check: MemberCheck | undefined): MemberCheck {
  return check ?? (memberId.trim() ? 'member' : 'nonmember')
}

/** Guests that buy a ticket (under-5s don't), with the age their price uses ('' counts as adult until chosen). */
function ticketGuests(form: CartForm, live: LiveChecks): { check: MemberCheck; age: TicketAge }[] {
  return form.guests
    .map((g: GuestForm, i) => ({ g, check: priceClass(g.memberId, live.guests[i]) }))
    .filter(x => x.g.ageGroup !== 'under5')
    .map(x => ({ check: x.check, age: x.g.ageGroup === 'youth' ? 'youth' as const : 'adult' as const }))
}

/**
 * Unsaved edits are priced from the LIVE member check (so a wrong ID / last
 * name shows the non-member price straight away). After a save with no edits
 * since, the server's priced cart is shown instead. Checkout reprices anyway.
 */
export function estimate(form: CartForm, ev: GalaEventPublic, isTopUp: boolean, signedIn: boolean, meActive: boolean, live: LiveChecks) {
  const prices = eventPrices(ev)
  const registrant: MemberCheck = signedIn ? (meActive ? 'member' : 'nonmember') : priceClass(form.memberId, live.registrant)
  const people = [
    ...(isTopUp ? [] : [{ check: registrant, age: 'adult' as const }]),
    ...ticketGuests(form, live),
  ]
  return cartTotals(people.map(p => priceFor(p.check, prices, p.age)), parseFloat(form.donation) || 0)
}

/**
 * An edit of a paid registration: added guests (live-priced, as above) vs the
 * paid guests ticked for removal → the one difference to settle. Same
 * changeTotals() the server uses, so the preview matches what happens.
 */
export function estimateChange(form: CartForm, ev: GalaEventPublic, live: LiveChecks, removedPrices: number[]) {
  const prices = eventPrices(ev)
  const added = ticketGuests(form, live).map(p => priceFor(p.check, prices, p.age))
  return changeTotals(added, removedPrices.map(price => ({ price })), parseFloat(form.donation) || 0)
}

export function SummaryPanel(props: {
  t: (en: string, zh: string) => string
  ev: GalaEventPublic
  form: CartForm
  update: (p: Partial<CartForm>) => void
  cart: GalaCartView | null
  dirty: boolean
  isTopUp: boolean
  signedIn: boolean
  meActive: boolean
  busy: null | 'save' | 'pay' | 'waitlist' | 'delete' | 'feedback' | 'cancel'
  onSave: () => void
  onPay: () => void
  onDiscard: () => void
  live: LiveChecks
  /** editing a paid registration: prices of the paid guests ticked for removal */
  removedPrices?: number[]
}) {
  const { t, ev, form, update, cart, dirty, isTopUp, signedIn, meActive, busy } = props
  const fresh = cart && !dirty
  const totals = fresh
    ? { memberCount: cart.memberCount, nonmemberCount: cart.nonmemberCount, youthCount: cart.youthCount, ticketTotal: cart.ticketTotal, total: cart.total }
    : estimate(form, ev, isTopUp, signedIn, meActive, props.live)
  const donation = parseFloat(form.donation) || 0
  const removedPrices = props.removedPrices ?? []
  const change = isTopUp && removedPrices.length ? estimateChange(form, ev, props.live, removedPrices) : null
  // Paid guests are replaced, never removed: at least one new guest per change.
  const replaceShort = isTopUp && removedPrices.length > form.guests.length
  const canGo = !replaceShort && (cart && !dirty ? cart.canPay : ev.registrationOpen)
  const payLabel = !change || change.kind === 'pay'
    ? (ev.isTest
        ? t(`Simulate payment (TEST — no charge) ${money(change ? change.charge : totals.total)}`, `模拟付款（测试，不扣款）${money(change ? change.charge : totals.total)}`)
        : `${t('Pay by card', '刷卡付款')} ${money(change ? change.charge : totals.total)}`)
    : t('Confirm change — nothing to pay', '确认修改（无需付款）')

  return (
    <Card title={t('Summary', '费用明细')}>
      <Field label={t('Extra contribution to the gala (optional)', '额外支持年会（选填）')}
        hint={t('Recorded separately as a donation.', '此部分将单独登记为捐款。')}>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-lantern-ink-soft">$</span>
          <input className={`${inputCls} pl-7`} type="number" min="0" step="1" inputMode="decimal"
            value={form.donation} placeholder="0" onChange={e => update({ donation: e.target.value })} />
        </div>
      </Field>

      <dl className="mt-5 space-y-2 text-sm">
        {totals.memberCount > 0 && (
          <div className="flex justify-between">
            <dt>{t('Member tickets', '会员票')} × {totals.memberCount} @ {money(ev.memberPrice)}</dt>
            <dd>{money(totals.memberCount * ev.memberPrice)}</dd>
          </div>
        )}
        {totals.nonmemberCount > 0 && (
          <div className="flex justify-between">
            <dt>{t('Non-member tickets', '非会员票')} × {totals.nonmemberCount} @ {money(ev.nonmemberPrice)}</dt>
            <dd>{money(totals.nonmemberCount * ev.nonmemberPrice)}</dd>
          </div>
        )}
        {totals.youthCount > 0 && (
          <div className="flex justify-between">
            <dt>{t('Youth tickets (5–17)', '青少年票（5–17岁）')} × {totals.youthCount} @ {money(ev.youthPrice)}</dt>
            <dd>{money(totals.youthCount * ev.youthPrice)}</dd>
          </div>
        )}
        {donation > 0 && (
          <div className="flex justify-between"><dt>{t('Extra contribution', '额外捐款')}</dt><dd>{money(donation)}</dd></div>
        )}
        {change && (
          <div className="flex justify-between text-emerald-700">
            <dt>{t(`Replaced guests × ${removedPrices.length}`, `被更换的来宾 × ${removedPrices.length}`)}</dt>
            <dd>−{money(change.removeTotal)}</dd>
          </div>
        )}
        {change && change.kind !== 'pay' ? (
          <div className="flex justify-between border-t border-lantern-line pt-2 text-base font-bold text-lantern-ink">
            <dt>{t('Nothing to pay', '无需付款')}</dt>
            <dd>{money(0)}</dd>
          </div>
        ) : (
        <div className="flex justify-between border-t border-lantern-line pt-2 text-base font-bold text-lantern-ink">
          <dt>{change ? t('To pay (difference)', '应付差额') : t('Total', '合计')}{!fresh && props.live.pending && <span className="font-normal text-xs text-lantern-ink-soft"> {t('(checking member IDs…)', '（正在核验会员号…）')}</span>}</dt>
          <dd>{money(change ? change.charge : totals.total)}</dd>
        </div>
        )}
      </dl>

      {change && change.kept > 0 && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {t(`Thank you! The ${money(change.kept)} difference is kept as your donation to the club — we don’t issue refunds.`,
             `感谢您！差额 ${money(change.kept)} 将作为您对俱乐部的捐赠——本活动不接受退款。`)}
        </p>
      )}
      <p className="text-xs text-lantern-ink-soft mt-3">
        {change
          ? t('New and replaced guests are settled as one difference: you pay any extra (no fee); a lower total is not refunded. Replaced guests stay registered until you confirm.',
              '新来宾与被更换的来宾合并结算差额：多出部分补交（无手续费），少于原金额不退款。确认前，被更换的来宾仍保留报名。')
          : t('Your spot is confirmed only after payment. Drafts are saved until the event.',
              '付款成功后才算报名完成。草稿会保留到活动当天。')}
      </p>

      <div className="mt-5 flex flex-col sm:flex-row gap-3">
        <button type="button" onClick={props.onPay} disabled={!!busy || !canGo}
          className="flex-1 inline-flex justify-center items-center gap-2 py-3 rounded-xl bg-brand-crimson text-white
                     font-semibold hover:opacity-90 disabled:opacity-50">
          {busy === 'pay' && <Loader2 className="h-4 w-4 animate-spin" />}
          {payLabel}
        </button>
        <button type="button" onClick={props.onSave} disabled={!!busy}
          className="inline-flex justify-center items-center gap-2 px-5 py-3 rounded-xl border border-lantern-line
                     font-medium text-lantern-ink hover:bg-lantern-blush disabled:opacity-50">
          {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />}
          {t('Save for later', '保存草稿')}
        </button>
      </div>
      {cart && (
        <button type="button" disabled={!!busy}
          onClick={() => {
            // Unpaid: nothing to refund — the saved registration (or unpaid change) is simply removed.
            const ok = window.confirm(cart.isTopUp
              ? t('Discard these unpaid changes? Your paid registration stays as it is.', '放弃这些未付款的修改？已付款的报名保持不变。')
              : t('Cancel this registration? It has not been paid, so nothing is charged and the saved details are deleted.',
                  '取消此报名？尚未付款，不会扣款，已保存的信息将被删除。'))
            if (ok) props.onDiscard()
          }}
          className="mt-3 w-full sm:w-auto inline-flex justify-center items-center gap-2 px-4 py-2 rounded-xl border border-red-200
                     text-sm text-red-700 hover:bg-red-50 disabled:opacity-50">
          {busy === 'delete' && <Loader2 className="h-4 w-4 animate-spin" />}
          {cart.isTopUp ? t('Discard unpaid changes', '放弃未付款的修改') : t('Cancel this registration (not paid)', '取消此报名（未付款）')}
        </button>
      )}
    </Card>
  )
}
