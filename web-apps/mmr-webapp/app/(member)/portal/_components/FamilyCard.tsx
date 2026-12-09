'use client'

import { useEffect, useState } from 'react'
import { Users, UserPlus, MapPin, CheckCircle } from 'lucide-react'
import {
  FAMILY_DISTRICTS, FAMILY_MAX, type AddFamilyField, type AddFamilyInput, type MyFamily,
} from '@/lib/family-shared'

type T = (en: string, zh: string) => string
const BLANK: AddFamilyInput = { firstName: '', lastName: '', email: '', district: '' }
const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-orange'

/**
 * "My family" on the dashboard: who is on the family membership, and an
 * "Add a family member" form (active family members, up to FAMILY_MAX).
 * Renders nothing for individual members. Rules live server-side in
 * lib/db/family-self.ts; this only shows what the API decides.
 */
export function FamilyCard({ lang }: { lang: string }) {
  const t: T = (en, zh) => (lang === 'zh' ? zh : en)
  const [family, setFamily] = useState<MyFamily | null>(null)
  const [open, setOpen]     = useState(false)
  const [form, setForm]     = useState<AddFamilyInput>(BLANK)
  const [busy, setBusy]     = useState(false)
  const [error, setError]   = useState<string | null>(null)
  const [fields, setFields] = useState<Partial<Record<AddFamilyField, string>>>({})
  const [done, setDone]     = useState<string | null>(null)

  useEffect(() => {
    let live = true
    fetch('/api/members/me/family')
      .then(r => r.json())
      .then(d => { if (live && d?.ok) setFamily(d.data) })
      .catch(() => {}) // a lost session redirects to HTML — just show nothing
    return () => { live = false }
  }, [])

  if (!family || family.reason === 'not_family') return null
  const me = family.members.find(m => m.isMe)

  function startAdd() {
    setForm({ ...BLANK, district: me?.district ?? '' }); setError(null); setFields({}); setDone(null); setOpen(true)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setFields({})
    try {
      const res = await fetch('/api/members/me/family', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.ok) {
        setError((lang === 'zh' ? d?.errorZh : d?.error) || t('Something went wrong — please try again.', '出错了，请重试。'))
        if (d?.fields) setFields(d.fields)
        return
      }
      setFamily(d.data.family)
      setDone(t(`${form.firstName} ${form.lastName} was added (member ID ${d.data.memberId}). We emailed everyone in the family the updated list.`,
                `已添加 ${form.firstName} ${form.lastName}（会员号 ${d.data.memberId}）。全家都会收到更新后的名单邮件。`))
      setOpen(false)
    } catch {
      setError(t('Something went wrong — please try again.', '出错了，请重试。'))
    } finally { setBusy(false) }
  }

  const field = (k: AddFamilyField, label: string, input: React.ReactNode) => (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {input}
      {fields[k] && <span className="block text-xs text-red-600 mt-1">{fields[k] === 'invalid' ? t('Please check this', '格式有误') : t('Required', '必填')}</span>}
    </label>
  )

  return (
    <section className="card p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-bold text-gray-900">
          <Users className="h-5 w-5 text-brand-navy" /> {t('My family membership', '我的家庭会员')}
        </h2>
        <span className="text-xs text-gray-500">{family.members.length} / {FAMILY_MAX}</span>
      </div>

      <ul className="divide-y divide-gray-100">
        {family.members.map(m => (
          <li key={m.memberId} className="py-2 flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-gray-900">{m.firstName} {m.lastName}{m.isMe && <span className="text-gray-400 font-normal"> · {t('you', '我')}</span>}</span>
            <span className="text-gray-500 flex items-center gap-2">
              <span className="font-mono">{m.memberId}</span>
              {m.district && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3.5 w-3.5" />{m.district}</span>}
            </span>
          </li>
        ))}
      </ul>

      {done && <p className="flex items-start gap-2 text-sm text-green-700"><CheckCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />{done}</p>}

      {!open && family.canAdd && (
        <button type="button" onClick={startAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-dashed border-gray-300 text-sm font-medium text-gray-600 hover:border-brand-orange hover:text-brand-orange">
          <UserPlus className="h-4 w-4" /> {t('Add a family member', '添加家庭成员')}
        </button>
      )}
      {!family.canAdd && family.reason === 'full' && (
        <p className="text-xs text-gray-500">{t(`Your family membership covers up to ${FAMILY_MAX} people.`, `家庭会员最多 ${FAMILY_MAX} 人，已满。`)}</p>
      )}
      {!family.canAdd && family.reason === 'not_active' && (
        <p className="text-xs text-gray-500">{t('Renew your membership to add family members.', '续费后即可添加家庭成员。')}</p>
      )}

      {open && (
        <form onSubmit={submit} className="rounded-xl border border-gray-200 p-4 space-y-3">
          <p className="text-sm text-gray-600">
            {t('Add someone who lives with you. They join your family membership right away at no extra cost, with the same expiration date, and get an email with their member ID.',
               '添加同住家人。对方立即加入您的家庭会员，无需另付费，到期日与您相同，并会收到含会员号的邮件。')}
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            {field('firstName', t('First name', '名'), <input className={inputCls} value={form.firstName} maxLength={60} onChange={e => setForm({ ...form, firstName: e.target.value })} />)}
            {field('lastName', t('Last name', '姓'), <input className={inputCls} value={form.lastName} maxLength={60} onChange={e => setForm({ ...form, lastName: e.target.value })} />)}
            {field('email', t('Their email (used to sign in)', '对方邮箱（用于登录）'), <input className={inputCls} type="email" value={form.email} maxLength={120} onChange={e => setForm({ ...form, email: e.target.value })} />)}
            {field('district', t('Team / district', '所属分队'),
              <select className={inputCls} value={form.district} onChange={e => setForm({ ...form, district: e.target.value })}>
                <option value="">{t('Select…', '请选择…')}</option>
                {FAMILY_DISTRICTS.map(d => <option key={d.value} value={d.value}>{lang === 'zh' ? d.zh : d.en}</option>)}
              </select>)}
          </div>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-brand-orange text-white text-sm font-semibold disabled:opacity-50">
              {busy ? t('Adding…', '添加中…') : t('Add to my family', '加入我的家庭会员')}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-xl text-sm text-gray-600 hover:bg-gray-100">
              {t('Cancel', '取消')}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
