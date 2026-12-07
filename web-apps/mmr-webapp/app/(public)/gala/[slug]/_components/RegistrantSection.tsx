'use client'

import { GALA_LIMITS, GALA_TEAMS, type MemberCheck } from '@/lib/gala-shared'
import { CheckBadge } from './GuestsSection'
import type { CartForm } from './useGalaCart'
import { Card, Field, LookupLink, inputCls } from './fields'

export function RegistrantSection(props: {
  t: (en: string, zh: string) => string
  lang: string
  form: CartForm
  update: (p: Partial<CartForm>) => void
  signedIn: boolean
  meActive: boolean | null
  /** live check of the typed member ID + last name (not signed in only) */
  check?: MemberCheck
}) {
  const { t, lang, form, update, signedIn, meActive, check } = props

  return (
    <Card title={t('Your details', '报名人信息')}>
      {signedIn ? (
        <p className="text-sm text-lantern-ink-soft mb-4">
          {t('Signed in as', '已登录：')} <strong>{form.firstName} {form.lastName}</strong> ({form.memberId}) —{' '}
          {meActive
            ? t('member price applies.', '按会员价计算。')
            : t('your membership is not active, so the non-member price applies. Renew to get the member price.',
                '您的会员资格未生效，按非会员价计算。续费后可享会员价。')}
        </p>
      ) : (
        <p className="text-sm text-lantern-ink-soft mb-4">
          {t('Members: sign in, or enter your member ID below, to get the member price.',
             '会员请先登录，或在下方填写会员号，即可享受会员价。')}{' '}
          <a href={`/login?from=${encodeURIComponent(typeof window === 'undefined' ? '/' : window.location.pathname)}`} className="text-brand-crimson underline">{t('Sign in', '登录')}</a>
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={t('First name', '名')} required>
          <input className={inputCls} value={form.firstName} disabled={signedIn} maxLength={GALA_LIMITS.nameMax}
            onChange={e => update({ firstName: e.target.value })} autoComplete="given-name" />
        </Field>
        <Field label={t('Last name', '姓')} required>
          <input className={inputCls} value={form.lastName} disabled={signedIn} maxLength={GALA_LIMITS.nameMax}
            onChange={e => update({ lastName: e.target.value })} autoComplete="family-name" />
        </Field>
        <Field label={t('Email', '邮箱')} required
          hint={t('Confirmation goes here.', '报名确认邮件会发到这里。')}>
          <input className={inputCls} type="email" value={form.email} maxLength={GALA_LIMITS.emailMax}
            onChange={e => update({ email: e.target.value })} autoComplete="email" />
        </Field>
        <Field label={t('WeChat ID (not display name)', '微信号（非微信名）')}>
          <input className={inputCls} value={form.wechatId} maxLength={GALA_LIMITS.wechatMax}
            onChange={e => update({ wechatId: e.target.value })} />
        </Field>
        <Field label={t('Team', '所属分队')}>
          <select className={inputCls} value={form.team} onChange={e => update({ team: e.target.value })}>
            <option value="">{t('Select…', '请选择…')}</option>
            {GALA_TEAMS.map(o => <option key={o.value} value={o.value}>{lang === 'zh' ? o.zh : o.en}</option>)}
          </select>
        </Field>
        {!signedIn && (
          <Field label={t('Member ID (optional)', '会员号（选填）')}
            hint={t('Checked against your last name. Leave blank if not a member.', '会与您的姓氏核对。非会员请留空。')}>
            <input className={inputCls} value={form.memberId} maxLength={GALA_LIMITS.memberIdMax}
              placeholder="A0123" onChange={e => update({ memberId: e.target.value })} />
            {form.memberId.trim() && check && <div className="mt-1.5"><CheckBadge check={check} t={t} /></div>}
            {(!form.memberId.trim() || check === 'unverified') && <LookupLink t={t} />}
          </Field>
        )}
      </div>
    </Card>
  )
}
