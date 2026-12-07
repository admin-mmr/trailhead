'use client'

import { useState } from 'react'
import { Mail, Search, MapPin } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { LOOKUP_LIMITS, type LookupMatch } from '@/lib/member-lookup-shared'

type Sent = Record<string, { ok: boolean; text: string }>

export default function MemberLookupClient() {
  const { lang } = useLang()
  const t = (en: string, zh: string) => (lang === 'zh' ? zh : en)
  const [query, setQuery]     = useState('')
  const [searched, setSearched] = useState('')
  const [busy, setBusy]       = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const [matches, setMatches] = useState<LookupMatch[] | null>(null)
  const [sending, setSending] = useState<string | null>(null)
  const [sent, setSent]       = useState<Sent>({})

  const errText = (d: { error?: string; errorZh?: string } | null) =>
    (lang === 'zh' ? d?.errorZh : d?.error) || t('Something went wrong — please try again.', '出错了，请重试。')

  async function search(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setMatches(null); setSent({})
    try {
      const res = await fetch('/api/member-lookup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.ok) { setError(errText(d)); return }
      setSearched(query)
      setMatches(d.matches)
    } catch { setError(errText(null)) } finally { setBusy(false) }
  }

  async function emailMe(m: LookupMatch) {
    setSending(m.ref)
    try {
      const res = await fetch('/api/member-lookup/email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: searched, ref: m.ref }),
      })
      const d = await res.json().catch(() => null)
      setSent(s => ({ ...s, [m.ref]: res.ok && d?.ok
        ? { ok: true, text: t(`Sent to ${d.sentTo}. Check your inbox (and spam folder).`, `已发送至 ${d.sentTo}，请查收邮件（含垃圾邮件箱）。`) }
        : { ok: false, text: errText(d) } }))
    } catch { setSent(s => ({ ...s, [m.ref]: { ok: false, text: errText(null) } })) } finally { setSending(null) }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 sm:px-6 py-12">
      <h1 className="section-title mb-3">{t('Find my member ID', '查询会员号')}</h1>
      <p className="text-gray-600 leading-relaxed mb-6">
        {t('Type your first and last name, or your member ID. Pick your record and we’ll email your member ID to the address on your membership — that address is also your sign-in email.',
           '输入您的名和姓，或会员号。选择您的记录后，我们会把会员号发送到您会员档案中的邮箱——该邮箱也是您的登录邮箱。')}
      </p>

      <form onSubmit={search} className="flex gap-2">
        <input value={query} onChange={e => setQuery(e.target.value)} maxLength={LOOKUP_LIMITS.queryMax}
          placeholder={t('e.g. Wei Chen', '例如 Wei Chen')} aria-label={t('Name or member ID', '姓名或会员号')}
          className="flex-1 px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-orange" />
        <button type="submit" disabled={busy || query.trim().length < LOOKUP_LIMITS.partMin}
          className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-brand-orange text-white font-semibold disabled:opacity-50">
          <Search className="h-4 w-4" /> {busy ? t('Searching…', '查询中…') : t('Search', '查询')}
        </button>
      </form>
      <p className="text-xs text-gray-500 mt-2">
        {t('Use the name on your membership, in English letters (pinyin). Either order works.', '请使用会员档案中的英文/拼音姓名，名姓顺序均可。')}
      </p>
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}

      {matches && (
        <div className="mt-6 space-y-3">
          {matches.length === 0 ? (
            <p className="text-sm text-gray-600">
              {t('No member found. Try the spelling on your membership, or write to ', '未找到会员。请尝试会员档案中的拼写，或联系 ')}
              <a className="underline" href="mailto:admin@mmrunners.org">admin@mmrunners.org</a>.
            </p>
          ) : matches.map(m => (
            <div key={m.ref} className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-gray-900">{m.name}</p>
                <p className="text-sm text-gray-500 flex items-center gap-2">
                  <span className="font-mono">{m.memberId}</span>
                  {m.district && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3.5 w-3.5" />{m.district}</span>}
                </p>
                {sent[m.ref] && <p className={`text-sm mt-1 ${sent[m.ref].ok ? 'text-green-700' : 'text-red-700'}`}>{sent[m.ref].text}</p>}
              </div>
              {m.hasEmail ? (
                <button type="button" onClick={() => emailMe(m)} disabled={sending === m.ref || sent[m.ref]?.ok}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-brand-orange text-brand-orange font-semibold text-sm disabled:opacity-50">
                  <Mail className="h-4 w-4" /> {sending === m.ref ? t('Sending…', '发送中…') : t('Email me', '发邮件给我')}
                </button>
              ) : (
                <p className="text-xs text-gray-500 max-w-[14rem]">{t('No email on file — write to admin@mmrunners.org.', '未登记邮箱，请联系 admin@mmrunners.org。')}</p>
              )}
            </div>
          ))}
          <p className="text-xs text-gray-500">
            {t('Member IDs are partly hidden here so nobody can use someone else’s. The full ID is only sent by email.',
               '为防止他人冒用，此处只显示部分会员号，完整会员号仅通过邮件发送。')}
          </p>
        </div>
      )}
    </div>
  )
}
