'use client'

import { useEffect, useRef, useState } from 'react'
import { Search, MapPin } from 'lucide-react'
import { inputCls } from './fields'

export interface PickedMember { memberId: string; firstName: string; lastName: string; district: string | null }

/**
 * "Club member? Search…" — signed-in members only (the gala page is public;
 * the parent renders this only with a session). Same data as the admin
 * member tooltip: name, ID, district. Uses /api/members/search, which is
 * 'member'-tier, so an anonymous visitor would just get a redirect.
 */
export function GuestMemberPicker({ t, onPick }: { t: (en: string, zh: string) => string; onPick: (m: PickedMember) => void }) {
  const [q, setQ]             = useState('')
  const [results, setResults] = useState<PickedMember[]>([])
  const [open, setOpen]       = useState(false)
  const [busy, setBusy]       = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    const query = q.trim()
    if (query.length < 2) { setResults([]); setOpen(false); return }
    const mine = ++seq.current
    const timer = setTimeout(async () => {
      setBusy(true)
      try {
        const res = await fetch(`/api/members/search?q=${encodeURIComponent(query)}&limit=8`)
        // A lost session 307s to /login (HTML) — json() throws, show nothing.
        const d = await res.json()
        if (mine === seq.current && res.ok && d.ok) { setResults(d.data); setOpen(true) }
      } catch {
        if (mine === seq.current) setResults([])
      } finally {
        if (mine === seq.current) setBusy(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [q])

  function pick(m: PickedMember) {
    onPick(m)
    setQ(''); setResults([]); setOpen(false)
  }

  return (
    <div className="relative mb-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-lantern-ink-soft" />
        <input className={`${inputCls} pl-9`} value={q} onChange={e => setQ(e.target.value)}
          onFocus={() => results.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={t('Club member? Search by name or member ID', '是会员？输入姓名或会员号搜索')}
          aria-label={t('Search club members', '搜索会员')} autoComplete="off" />
      </div>
      {open && (
        <ul className="absolute z-20 mt-1 w-full rounded-xl border border-lantern-line bg-white shadow-lg max-h-64 overflow-auto">
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-lantern-ink-soft">{busy ? t('Searching…', '搜索中…') : t('No active member found', '未找到有效会员')}</li>
          ) : results.map(m => (
            <li key={m.memberId}>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(m)}
                className="w-full text-left px-3 py-2 hover:bg-lantern-blush flex items-center justify-between gap-3">
                <span className="font-medium text-lantern-ink">{m.firstName} {m.lastName}</span>
                <span className="text-xs text-lantern-ink-soft flex items-center gap-2">
                  <span className="font-mono">{m.memberId}</span>
                  {m.district && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{m.district}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
