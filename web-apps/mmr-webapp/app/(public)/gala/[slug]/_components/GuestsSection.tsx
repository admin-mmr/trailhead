'use client'

import { Plus, Trash2 } from 'lucide-react'
import { GALA_LIMITS, type MemberCheck } from '@/lib/gala-shared'
import type { CartForm, GuestForm } from './useGalaCart'
import { Card, Field, inputCls } from './fields'

const BLANK: GuestForm = { firstName: '', lastName: '', memberId: '', email: '' }

export function CheckBadge(props: { check: MemberCheck | undefined; t: (en: string, zh: string) => string }) {
  const { check, t } = props
  if (!check) return null
  const map: Record<MemberCheck, [string, string]> = {
    member:     ['bg-emerald-50 text-emerald-700', t('Member price', '会员价')],
    nonmember:  ['bg-gray-100 text-gray-600',      t('Non-member price', '非会员价')],
    unverified: ['bg-amber-50 text-amber-800',     t('ID and last name don’t match — non-member price', '会员号与姓氏不符，按非会员价')],
    inactive:   ['bg-amber-50 text-amber-800',     t('Membership not active — non-member price', '会员资格未生效，按非会员价')],
  }
  const [cls, label] = map[check]
  return <span className={`inline-block text-xs px-2 py-0.5 rounded-full ${cls}`}>{label}</span>
}

export function GuestsSection(props: {
  t: (en: string, zh: string) => string
  form: CartForm
  update: (p: Partial<CartForm>) => void
  maxGuests: number
  /** member checks from the last save, aligned with form.guests (absent when edited since) */
  checks?: (MemberCheck | undefined)[]
  isTopUp: boolean
}) {
  const { t, form, update, maxGuests, checks, isTopUp } = props
  const setGuest = (i: number, patch: Partial<GuestForm>) =>
    update({ guests: form.guests.map((g, j) => (j === i ? { ...g, ...patch } : g)) })
  const remove = (i: number) => update({ guests: form.guests.filter((_, j) => j !== i) })
  const add = () => update({ guests: [...form.guests, { ...BLANK }] })

  return (
    <Card title={isTopUp ? t('Add guests', '追加亲属朋友') : t('Family & friends', '亲属朋友')}>
      <p className="text-sm text-lantern-ink-soft mb-4">
        {t(`Club members pay the member price when their member ID matches their last name. Add an email and we’ll send that guest their own confirmation (members without one get it at the address on file). Up to ${maxGuests} more.`,
           `会员需填写会员号（与姓氏核对）方可享会员价。填写邮箱的来宾会收到自己的报名确认（会员未填则发到会员档案邮箱）。最多还可添加 ${maxGuests} 位。`)}
      </p>

      <div className="space-y-4">
        {form.guests.map((g, i) => (
          <div key={i} className="rounded-xl border border-lantern-line p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-lantern-ink">{t('Guest', '来宾')} {i + 1}</span>
              <div className="flex items-center gap-2">
                <CheckBadge check={checks?.[i]} t={t} />
                <button type="button" onClick={() => remove(i)} aria-label={t('Remove guest', '删除来宾')}
                  className="p-1.5 rounded-lg text-lantern-ink-soft hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={t('First name', '名')} required>
                <input className={inputCls} value={g.firstName} maxLength={GALA_LIMITS.nameMax}
                  onChange={e => setGuest(i, { firstName: e.target.value })} />
              </Field>
              <Field label={t('Last name', '姓')} required>
                <input className={inputCls} value={g.lastName} maxLength={GALA_LIMITS.nameMax}
                  onChange={e => setGuest(i, { lastName: e.target.value })} />
              </Field>
              <Field label={t('Member ID (if member)', '会员号（会员填写）')}>
                <input className={inputCls} value={g.memberId} maxLength={GALA_LIMITS.memberIdMax} placeholder="A0123"
                  onChange={e => setGuest(i, { memberId: e.target.value })} />
              </Field>
              <Field label={t('Email (optional)', '邮箱（选填）')}>
                <input className={inputCls} type="email" inputMode="email" autoComplete="off" value={g.email}
                  maxLength={GALA_LIMITS.emailMax} placeholder="name@example.com"
                  onChange={e => setGuest(i, { email: e.target.value })} />
              </Field>
            </div>
          </div>
        ))}
      </div>

      <button type="button" onClick={add} disabled={form.guests.length >= maxGuests}
        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-dashed border-lantern-line
                   text-sm font-medium text-lantern-ink-soft hover:border-brand-crimson hover:text-brand-crimson
                   disabled:opacity-40 disabled:cursor-not-allowed">
        <Plus className="h-4 w-4" /> {t('Add a guest', '添加一位')}
      </button>
    </Card>
  )
}
