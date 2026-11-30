'use client'

import { useState } from 'react'
import { Search, Loader2 } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import type { MemberResult } from '@/lib/db/nyrr-results'
import CandidateList from './CandidateList'

/**
 * Self-service NYRR result linking across ALL races: collect the two fields the
 * matcher needs, then have the member confirm which candidate rows are theirs.
 *
 * Nothing is linked without an explicit tick. A wrong link poisons
 * NYRRRunnerName, which then makes the admin's Tier-1 matcher confidently
 * recreate the bad match — so the copy warns about it and the server re-checks
 * every id against the candidate criteria anyway.
 */
export default function NyrrLinkForm({
  initialName,
  initialYear,
  onLinked,
}: {
  initialName: string | null
  initialYear: number | null
  onLinked: () => void
}) {
  const { T } = useLang()

  const [name, setName] = useState(initialName ?? '')
  const [year, setYear] = useState(initialYear != null ? String(initialYear) : '')
  const [candidates, setCandidates] = useState<MemberResult[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const yearNum = Number(year)
  const canSearch = name.trim().length >= 2 && Number.isInteger(yearNum) && yearNum >= 1900

  async function search(e: React.FormEvent) {
    e.preventDefault()
    if (!canSearch) { setError(T('link.invalid')); return }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/members/me/nyrr-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nyrrRunnerName: name.trim(), yearBorn: yearNum }),
      })
      const json = await res.json()
      if (!res.ok || !json?.ok) throw new Error(json?.error ?? `HTTP ${res.status}`)
      setCandidates(json.data.candidates as MemberResult[])
    } catch (err) {
      console.error('[nyrr-link] search failed:', err)
      setError(T('link.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={search} className="card p-6 max-w-lg space-y-4">
        <div>
          <h2 className="font-bold text-gray-900">{T('link.heading')}</h2>
          <p className="text-sm text-gray-500 mt-1">{T('link.intro')}</p>
        </div>

        <div>
          <label htmlFor="nyrr-name" className="block text-sm font-medium text-gray-700 mb-1.5">
            {T('link.nameLabel')}
          </label>
          <input
            id="nyrr-name"
            type="text"
            className="input-field"
            value={name}
            maxLength={100}
            onChange={e => setName(e.target.value)}
            placeholder="John Smith"
          />
          <p className="text-xs text-gray-400 mt-1">{T('link.nameHint')}</p>
        </div>

        <div>
          <label htmlFor="nyrr-year" className="block text-sm font-medium text-gray-700 mb-1.5">
            {T('link.yearLabel')}
          </label>
          <input
            id="nyrr-year"
            type="number"
            className="input-field"
            value={year}
            onChange={e => setYear(e.target.value)}
            placeholder="1990"
          />
          <p className="text-xs text-gray-400 mt-1">{T('link.yearHint')}</p>
        </div>

        <button type="submit" disabled={busy} className="btn-primary flex items-center gap-2">
          {busy
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <Search className="h-4 w-4" />}
          {busy ? T('link.searching') : T('link.search')}
        </button>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>

      {candidates?.length === 0 && (
        <div className="card p-6 max-w-lg">
          <p className="font-medium text-gray-900">{T('link.noneFound')}</p>
          <p className="text-sm text-gray-500 mt-1">{T('link.noneHint')}</p>
        </div>
      )}

      {candidates && candidates.length > 0 && (
        <CandidateList
          candidates={candidates}
          title={T('link.candidates')}
          hint={T('link.candidatesHint')}
          onLinked={onLinked}
        />
      )}
    </div>
  )
}
