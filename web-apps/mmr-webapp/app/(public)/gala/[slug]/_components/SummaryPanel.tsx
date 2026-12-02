'use client'

import { Loader2 } from 'lucide-react'
import { cartTotals, priceFor, type GalaCartView, type GalaEventPublic, type MemberCheck } from '@/lib/gala-shared'
import type { CartForm } from './useGalaCart'
import { Card, Field, inputCls, money } from './fields'

export interface LiveChecks { registrant?: MemberCheck; guests: (MemberCheck | undefined)[]; pending: boolean }

/** One row's price class: the live check when we have it; while it is pending, a typed ID counts as member. */
function priceClass(memberId: string, check: MemberCheck | undefined): MemberCheck {
  return check ?? (memberId.trim() ? 'member' : 'nonmember')
}

/**
 * Unsaved edits are priced from the LIVE member check (so a wrong ID / last
 * name shows the non-member price straight away). After a save with no edits
 * since, the server's priced cart is shown instead. Checkout reprices anyway.
 */
export function estimate(form: CartForm, ev: GalaEventPublic, isTopUp: boolean, signedIn: boolean, meActive: boolean, live: LiveChecks) {
  const prices = { member: ev.memberPrice, nonmember: ev.nonmemberPrice }
  const people: MemberCheck[] = [
    ...(isTopUp ? [] : [signedIn ? (meActive ? 'member' : 'nonmember') : priceClass(form.memberId, live.registrant)] as MemberCheck[]),
    ...form.guests.map((g, i) => priceClass(g.memberId, live.guests[i])),
  ]
  return cartTotals(people.map(c => priceFor(c, prices)), parseFloat(form.donation) || 0)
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
  busy: null | 'save' | 'pay' | 'waitlist' | 'delete' | 'feedback'
  onSave: () => void
  onPay: () => void
  onDiscard: () => void
  live: LiveChecks
}) {
  const { t, ev, form, update, cart, dirty, isTopUp, signedIn, meActive, busy } = props
  const fresh = cart && !dirty
  const totals = fresh
    ? { memberCount: cart.memberCount, nonmemberCount: cart.nonmemberCount, ticketTotal: cart.ticketTotal, total: cart.total }
    : estimate(form, ev, isTopUp, signedIn, meActive, props.live)
  const donation = parseFloat(form.donation) || 0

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
        {donation > 0 && (
          <div className="flex justify-between"><dt>{t('Extra contribution', '额外捐款')}</dt><dd>{money(donation)}</dd></div>
        )}
        <div className="flex justify-between border-t border-lantern-line pt-2 text-base font-bold text-lantern-ink">
          <dt>{t('Total', '合计')}{!fresh && props.live.pending && <span className="font-normal text-xs text-lantern-ink-soft"> {t('(checking member IDs…)', '（正在核验会员号…）')}</span>}</dt>
          <dd>{money(totals.total)}</dd>
        </div>
      </dl>

      <p className="text-xs text-lantern-ink-soft mt-3">
        {t('Your spot is confirmed only after payment. Drafts are saved until the event.',
           '付款成功后才算报名完成。草稿会保留到活动当天。')}
      </p>

      <div className="mt-5 flex flex-col sm:flex-row gap-3">
        <button type="button" onClick={props.onPay} disabled={!!busy || (cart ? !cart.canPay : !ev.registrationOpen)}
          className="flex-1 inline-flex justify-center items-center gap-2 py-3 rounded-xl bg-brand-crimson text-white
                     font-semibold hover:opacity-90 disabled:opacity-50">
          {busy === 'pay' && <Loader2 className="h-4 w-4 animate-spin" />}
          {ev.isTest
            ? t(`Simulate payment (TEST — no charge) ${money(totals.total)}`, `模拟付款（测试，不扣款）${money(totals.total)}`)
            : `${t('Pay by card', '刷卡付款')} ${money(totals.total)}`}
        </button>
        <button type="button" onClick={props.onSave} disabled={!!busy}
          className="inline-flex justify-center items-center gap-2 px-5 py-3 rounded-xl border border-lantern-line
                     font-medium text-lantern-ink hover:bg-lantern-blush disabled:opacity-50">
          {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />}
          {t('Save for later', '保存草稿')}
        </button>
      </div>
      {cart && (
        <button type="button" onClick={props.onDiscard} disabled={!!busy}
          className="mt-3 text-xs text-lantern-ink-soft underline hover:text-red-600 disabled:opacity-50">
          {t('Delete this draft', '删除草稿')}
        </button>
      )}
    </Card>
  )
}
