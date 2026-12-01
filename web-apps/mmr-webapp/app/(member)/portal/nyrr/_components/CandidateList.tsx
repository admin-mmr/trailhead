'use client'

import { useState } from 'react'
import { Loader2, Link2 } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { formatLongDate } from '@/lib/date'
import type { MemberResult } from '@/lib/db/nyrr-results'

/**
 * Checklist of candidate runner rows the member confirms as theirs. Nothing is
 * linked without an explicit tick, and the server re-checks every id against
 * the candidate criteria saved on the profile.
 */
export default function CandidateList({
  candidates,
  title,
  hint,
  onLinked,
  onSkip,
}: {
  candidates: MemberResult[]
  title: string
  hint: string
  onLinked: () => void
  onSkip?: () => void
}) {
  const { lang, T } = useLang()
  const locale = lang === 'zh' ? 'zh-CN' : 'en-US'
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm() {
    if (!picked.size) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/members/me/nyrr-link/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runnerIds: Array.from(picked) }),
      })
      const json = await res.json()
      if (!res.ok || !json?.ok) throw new Error(json?.error ?? `HTTP ${res.status}`)
      onLinked()
    } catch (err) {
      console.error('[nyrr-link] confirm failed:', err)
      setError(T('link.confirmFailed'))
    } finally {
      setBusy(false)
    }
  }

  const toggle = (id: number) =>
    setPicked(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="card p-6">
      <h3 className="font-bold text-gray-900">{title}</h3>
      <p className="text-sm text-gray-500 mt-1 mb-2">{hint}</p>

      <div className="flex gap-3 mb-3 text-xs">
        <button type="button" onClick={() => setPicked(new Set(candidates.map(c => c.id)))}
                className="text-brand-navy hover:underline">
          {T('link.selectAll')}
        </button>
        <button type="button" onClick={() => setPicked(new Set())}
                className="text-gray-500 hover:underline">
          {T('link.clearAll')}
        </button>
      </div>

      <ul className="space-y-2 max-h-96 overflow-y-auto">
        {candidates.map(c => (
          <li key={c.id}>
            <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-100 hover:border-brand-navy/30 cursor-pointer">
              <input
                type="checkbox"
                checked={picked.has(c.id)}
                onChange={() => toggle(c.id)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-gray-900">{c.eventName}</span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {formatLongDate(c.eventDate, locale)}
                  {c.distance && ` · ${c.distance}`}
                  {c.finishTime && ` · ${c.finishTime}`}
                  {c.age != null && c.age > 0 && ` · ${T('link.age')} ${c.age}`}
                  {c.bibNumber && ` · #${c.bibNumber}`}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-3 mt-4">
        <button
          type="button"
          onClick={confirm}
          disabled={busy || picked.size === 0}
          className="btn-primary flex items-center gap-2 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          {busy ? T('link.confirming') : `${T('link.confirm')} (${picked.size})`}
        </button>
        {onSkip && (
          <button type="button" onClick={onSkip} disabled={busy}
                  className="text-sm text-gray-500 hover:underline">
            {T('race.skip')}
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
    </div>
  )
}
