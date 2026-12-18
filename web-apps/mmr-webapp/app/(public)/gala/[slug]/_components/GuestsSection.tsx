'use client'

import { Plus, Repeat, Trash2, Undo2 } from 'lucide-react'
import { GALA_LIMITS, priceTypeLabel, type AgeGroup, type MemberCheck, type PriceType } from '@/lib/gala-shared'
import type { CartForm, GuestForm } from './useGalaCart'
import { Card, Field, LookupLink, inputCls } from './fields'
import { GuestMemberPicker } from './GuestMemberPicker'

export interface PaidGuest { key: string; firstName: string; lastName: string; priceType: PriceType; price: number }

const BLANK: GuestForm = { firstName: '', lastName: '', memberId: '', email: '', ageGroup: '' }

const AGES: { value: AgeGroup; en: string; zh: string }[] = [
  { value: 'adult',  en: '18 and over',          zh: '18岁以上（含18岁）' },
  { value: 'youth',  en: '5 to 17',              zh: '5岁到18岁（含5岁）' },
  { value: 'under5', en: 'Under 5',              zh: '小于5岁' },
]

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
  /** price for guests aged 5–17 */
  youthPrice: number
  /** live member checks, aligned with form.guests (undefined while checking) */
  checks?: (MemberCheck | undefined)[]
  isTopUp: boolean
  /** editing a paid registration: the guests already paid for, removable in this edit */
  paidGuests?: PaidGuest[]
  /** new guests can be added (registration open) */
  canAdd?: boolean
  /** signed-in member: offer the member search (name · ID · district) */
  signedIn?: boolean
}) {
  const { t, form, update, maxGuests, youthPrice, checks, isTopUp, paidGuests = [], canAdd = true, signedIn = false } = props
  const removing = new Set(form.removeGuests)
  // No refunds (12-07): a paid guest can only be REPLACED. Marking one for a
  // change opens a blank row for the new guest; the server refuses an edit
  // with more replaced guests than added ones.
  const toggleRemove = (key: string) => {
    if (removing.has(key)) { update({ removeGuests: form.removeGuests.filter(k => k !== key) }); return }
    const removeGuests = [...form.removeGuests, key]
    const guests = form.guests.length < removeGuests.length ? [...form.guests, { ...BLANK }] : form.guests
    update({ removeGuests, guests })
  }
  const short = isTopUp && form.removeGuests.length > form.guests.length
  const setGuest = (i: number, patch: Partial<GuestForm>) =>
    update({ guests: form.guests.map((g, j) => (j === i ? { ...g, ...patch } : g)) })
  const remove = (i: number) => update({ guests: form.guests.filter((_, j) => j !== i) })
  const add = () => update({ guests: [...form.guests, { ...BLANK }] })

  return (
    <Card title={isTopUp ? t('Change guests', '修改来宾') : t('Family & friends', '亲属朋友')}>
      {isTopUp && paidGuests.length > 0 && (
        <div className="mb-5">
          <h3 className="text-sm font-semibold text-lantern-ink mb-2">{t('Already registered', '已报名的来宾')}</h3>
          <ul className="space-y-2">
            {paidGuests.map(p => {
              const gone = removing.has(p.key)
              return (
                <li key={p.key} className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm
                    ${gone ? 'border-amber-200 bg-amber-50' : 'border-lantern-line'}`}>
                  <span className={gone ? 'line-through text-lantern-ink-soft' : ''}>
                    {p.firstName} {p.lastName} · {(l => t(l.en, l.zh))(priceTypeLabel(p.priceType))} ${p.price}
                  </span>
                  <button type="button" onClick={() => toggleRemove(p.key)}
                    disabled={!gone && !canAdd}
                    className={`inline-flex items-center gap-1 text-xs font-medium disabled:opacity-40 ${gone ? 'text-lantern-ink' : 'text-brand-crimson'}`}>
                    {gone ? <><Undo2 className="h-3.5 w-3.5" />{t('Keep', '保留')}</> : <><Repeat className="h-3.5 w-3.5" />{t('Change', '更换')}</>}
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-xs text-lantern-ink-soft">
            {t('Paid guests can’t be removed — we don’t issue refunds — but you can change a guest to someone else below.',
               '已付款的来宾不能删除（本活动不接受退款），但可以在下方更换为其他人。')}
          </p>
          {short && (
            <p className="mt-2 text-xs text-red-700">
              {t('Add one new guest for each guest you change.', '每更换一位来宾，请在下方添加一位新来宾。')}
            </p>
          )}
        </div>
      )}
      {isTopUp && <h3 className="text-sm font-semibold text-lantern-ink mb-2">{t('New guests', '新来宾')}</h3>}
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
                <button type="button" onClick={() => remove(i)} aria-label={t('Remove guest', '删除来宾')}
                  className="p-1.5 rounded-lg text-lantern-ink-soft hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            {signedIn && g.ageGroup !== 'under5' && (
              <GuestMemberPicker t={t}
                onPick={m => setGuest(i, { firstName: m.firstName, lastName: m.lastName, memberId: m.memberId })} />
            )}
            <Field label={t('Age', '年龄')} required>
              <div role="radiogroup" className="flex flex-wrap gap-2 mb-3">
                {AGES.map(a => (
                  <label key={a.value}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm cursor-pointer
                      ${g.ageGroup === a.value ? 'border-brand-crimson bg-red-50 text-brand-crimson' : 'border-lantern-line'}`}>
                    <input type="radio" className="sr-only" name={`guest-age-${i}`} value={a.value}
                      checked={g.ageGroup === a.value} onChange={() => setGuest(i, { ageGroup: a.value })} />
                    {t(a.en, a.zh)}
                  </label>
                ))}
              </div>
            </Field>
            {g.ageGroup === 'under5' && (
              <div className="mb-3 rounded-xl bg-emerald-50 text-emerald-800 text-sm px-3 py-2 flex items-center justify-between gap-3">
                <span>{t('Children under 5 don’t need to register — just bring them to the gala.',
                         '5岁以下儿童无需报名，可直接带来年会。')}</span>
                <button type="button" onClick={() => remove(i)} className="shrink-0 underline font-medium">
                  {t('Remove', '删除')}
                </button>
              </div>
            )}
            {g.ageGroup === 'youth' && (
              <p className="mb-3 text-xs text-lantern-ink-soft">
                {t(`Youth ticket $${youthPrice} (half price), member or not.`, `青少年半价票 $${youthPrice}（会员非会员同价）。`)}
              </p>
            )}
            {g.ageGroup !== 'under5' && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                {g.ageGroup !== 'youth' && g.memberId.trim() && checks?.[i] && <div className="mt-1.5"><CheckBadge check={checks[i]} t={t} /></div>}
                {!g.memberId.trim() && <LookupLink t={t} />}
              </Field>
              <Field label={t('Email (optional)', '邮箱（选填）')}>
                <input className={inputCls} type="email" inputMode="email" autoComplete="off" value={g.email}
                  maxLength={GALA_LIMITS.emailMax} placeholder="name@example.com"
                  onChange={e => setGuest(i, { email: e.target.value })} />
              </Field>
            </div>}
          </div>
        ))}
      </div>

      {!canAdd && (
        <p className="mt-3 text-xs text-lantern-ink-soft">{t('Registration is closed, so new guests can’t be added.', '报名已截止，无法再追加来宾。')}</p>
      )}
      <button type="button" onClick={add} disabled={!canAdd || form.guests.length >= maxGuests}
        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-dashed border-lantern-line
                   text-sm font-medium text-lantern-ink-soft hover:border-brand-crimson hover:text-brand-crimson
                   disabled:opacity-40 disabled:cursor-not-allowed">
        <Plus className="h-4 w-4" /> {t('Add a guest', '添加一位')}
      </button>
    </Card>
  )
}
