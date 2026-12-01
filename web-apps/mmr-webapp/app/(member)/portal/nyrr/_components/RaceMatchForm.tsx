'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, Loader2, CheckCircle2, XCircle, Link2 } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { formatLongDate } from '@/lib/date'
import type { TranslationKey } from '@/lib/i18n/translations'
import type { MemberResult } from '@/lib/db/nyrr-results'
import type { MatchableEvent, RaceMatchOutcome, RaceMatchQuery } from '@/lib/db/nyrr-race-match'
import CandidateList from './CandidateList'

type Mode = 'bib' | 'name'

/** Headline + hint for each "we didn't link anything" outcome. */
const MISS_COPY: Record<Exclude<RaceMatchOutcome['status'], 'found'>, [TranslationKey, TranslationKey]> = {
  not_found: ['race.notFound', 'race.notFoundHint'],
  ambiguous: ['race.ambiguous', 'race.ambiguousHint'],
  taken:     ['race.taken', 'race.takenHint'],
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  // A gated route 307s to /login at the edge — json() throws on the HTML.
  const json = await res.json()
  if (!res.ok || !json?.ok) throw new Error(json?.error ?? `HTTP ${res.status}`)
  return json.data as T
}

/**
 * "Find me in one race": the member picks a race they ran and gives their bib,
 * or the name + age NYRR recorded. We say whether we found them; if so they
 * confirm, the row is linked, and any other races matching that identity are
 * offered for confirmation.
 */
export default function RaceMatchForm({
  initialName,
  onLinked,
}: {
  initialName: string | null
  onLinked: () => void
}) {
  const { lang, T } = useLang()
  const locale = lang === 'zh' ? 'zh-CN' : 'en-US'

  const [events, setEvents] = useState<MatchableEvent[] | null>(null)
  const [eventId, setEventId] = useState('')
  const [mode, setMode] = useState<Mode>('bib')
  const [bib, setBib] = useState('')
  const [name, setName] = useState(initialName ?? '')
  const [age, setAge] = useState('')
  const [outcome, setOutcome] = useState<RaceMatchOutcome | null>(null)
  const [query, setQuery] = useState<RaceMatchQuery | null>(null)
  const [others, setOthers] = useState<MemberResult[] | null>(null)
  const [busy, setBusy] = useState<'search' | 'link' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    fetch('/api/members/me/nyrr-match', { signal: ctrl.signal })
      .then(r => r.json())
      .then(json => {
        if (!json?.ok) throw new Error(json?.error ?? 'load failed')
        setEvents(json.data.events as MatchableEvent[])
      })
      .catch(err => {
        if ((err as Error)?.name === 'AbortError') return
        console.error('[race-match] events failed:', err)
        setError(T('common.error'))
        setEvents([])
      })
    return () => ctrl.abort()
    // T is recreated every render (not memoized); depending on it would refetch forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Newest year first, races grouped under it.
  const byYear = useMemo(() => {
    const groups = new Map<string, MatchableEvent[]>()
    for (const e of events ?? []) {
      const y = e.date.slice(0, 4)
      groups.set(y, [...(groups.get(y) ?? []), e])
    }
    return Array.from(groups.entries())
  }, [events])

  const selected = events?.find(e => String(e.id) === eventId) ?? null

  function buildQuery(): RaceMatchQuery | null {
    if (!selected) return null
    if (mode === 'bib') {
      const b = bib.trim().replace(/^#\s*/, '')
      return b ? { eventId: selected.id, bib: b } : null
    }
    const a = Number(age)
    if (name.trim().length < 2 || !Number.isInteger(a) || a < 5 || a > 100) return null
    return { eventId: selected.id, name: name.trim(), age: a }
  }

  async function search(e: React.FormEvent) {
    e.preventDefault()
    const q = buildQuery()
    if (!q) { setError(T(mode === 'bib' ? 'race.invalidBib' : 'race.invalidName')); return }
    setBusy('search')
    setError(null)
    setOutcome(null)
    try {
      setOutcome(await postJson<RaceMatchOutcome>('/api/members/me/nyrr-match', q))
      setQuery(q)
    } catch (err) {
      console.error('[race-match] lookup failed:', err)
      setError(T('link.failed'))
    } finally {
      setBusy(null)
    }
  }

  async function link() {
    if (outcome?.status !== 'found' || !query) return
    setBusy('link')
    setError(null)
    try {
      const data = await postJson<{ candidates: MemberResult[] }>(
        '/api/members/me/nyrr-match/confirm',
        { runnerId: outcome.match.id, query }
      )
      if (data.candidates.length) setOthers(data.candidates)
      else onLinked()
    } catch (err) {
      console.error('[race-match] link failed:', err)
      setError(T('link.confirmFailed'))
    } finally {
      setBusy(null)
    }
  }

  if (others) {
    return (
      <div className="space-y-4">
        <div className="card p-4 flex items-center gap-2 text-sm text-green-800 bg-green-50 border-green-100">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {T('race.linkedOne')}
        </div>
        <CandidateList candidates={others} title={T('race.othersTitle')} hint={T('link.candidatesHint')}
                       onLinked={onLinked} onSkip={onLinked} />
      </div>
    )
  }

  const tab = (m: Mode, label: string) => (
    <button type="button" onClick={() => { setMode(m); setOutcome(null); setError(null) }}
            aria-pressed={mode === m}
            className={`px-3 py-1.5 text-sm rounded-lg ${mode === m
              ? 'bg-brand-navy text-white' : 'text-gray-600 hover:bg-gray-100'}`}>
      {label}
    </button>
  )

  return (
    <div className="space-y-4">
      <form onSubmit={search} className="card p-6 max-w-lg space-y-4">
        <div>
          <h2 className="font-bold text-gray-900">{T('race.heading')}</h2>
          <p className="text-sm text-gray-500 mt-1">{T('race.intro')}</p>
        </div>

        <div>
          <label htmlFor="race-event" className="block text-sm font-medium text-gray-700 mb-1.5">
            {T('race.eventLabel')}
          </label>
          <select id="race-event" className="input-field" value={eventId} disabled={!events}
                  onChange={e => { setEventId(e.target.value); setOutcome(null) }}>
            <option value="">{events ? T('race.eventPlaceholder') : T('common.loading')}</option>
            {byYear.map(([year, list]) => (
              <optgroup key={year} label={year}>
                {list.map(ev => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} — {formatLongDate(ev.date, locale)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {selected && !selected.fullField && (
            <p className="text-xs text-amber-700 mt-1">{T('race.teamOnly')}</p>
          )}
        </div>

        <div className="flex gap-2">
          {tab('bib', T('race.byBib'))}
          {tab('name', T('race.byName'))}
        </div>

        {mode === 'bib' ? (
          <div>
            <label htmlFor="race-bib" className="block text-sm font-medium text-gray-700 mb-1.5">
              {T('race.bibLabel')}
            </label>
            <input id="race-bib" type="text" inputMode="numeric" className="input-field" value={bib}
                   maxLength={21} onChange={e => setBib(e.target.value)} placeholder="1234" />
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="race-name" className="block text-sm font-medium text-gray-700 mb-1.5">
                {T('link.nameLabel')}
              </label>
              <input id="race-name" type="text" className="input-field" value={name} maxLength={100}
                     onChange={e => setName(e.target.value)} placeholder="John Smith" />
            </div>
            <div>
              <label htmlFor="race-age" className="block text-sm font-medium text-gray-700 mb-1.5">
                {T('race.ageLabel')}
              </label>
              <input id="race-age" type="number" className="input-field" value={age}
                     onChange={e => setAge(e.target.value)} placeholder="35" />
            </div>
          </div>
        )}

        <button type="submit" disabled={busy !== null || !selected}
                className="btn-primary flex items-center gap-2 disabled:opacity-50">
          {busy === 'search' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {busy === 'search' ? T('link.searching') : T('race.search')}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>

      {outcome && outcome.status === 'found' && (
        <div className="card p-6 max-w-lg border-green-200" role="status">
          <p className="flex items-center gap-2 font-bold text-green-800">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> {T('race.found')}
          </p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-gray-500">{T('race.runner')}</dt><dd>{outcome.match.runnerName}</dd>
            <dt className="text-gray-500">{T('race.race')}</dt><dd>{outcome.match.eventName}</dd>
            {outcome.match.bibNumber && (<><dt className="text-gray-500">{T('race.bib')}</dt><dd>#{outcome.match.bibNumber}</dd></>)}
            {outcome.match.age != null && outcome.match.age > 0 && (<><dt className="text-gray-500">{T('link.age')}</dt><dd>{outcome.match.age}</dd></>)}
            {outcome.match.finishTime && (<><dt className="text-gray-500">{T('race.time')}</dt><dd>{outcome.match.finishTime}</dd></>)}
          </dl>
          <div className="flex flex-wrap items-center gap-3 mt-4">
            <button type="button" onClick={link} disabled={busy !== null}
                    className="btn-primary flex items-center gap-2">
              {busy === 'link' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              {busy === 'link' ? T('link.confirming') : T('race.thatsMe')}
            </button>
            <button type="button" onClick={() => setOutcome(null)} disabled={busy !== null}
                    className="text-sm text-gray-500 hover:underline">
              {T('race.notMe')}
            </button>
          </div>
        </div>
      )}

      {outcome && outcome.status !== 'found' && (
        <div className="card p-6 max-w-lg" role="status">
          <p className="flex items-center gap-2 font-medium text-gray-900">
            <XCircle className="h-5 w-5 text-gray-400" aria-hidden="true" />
            {T(MISS_COPY[outcome.status][0])}
          </p>
          <p className="text-sm text-gray-500 mt-1">
            {T(MISS_COPY[outcome.status][1])}
            {outcome.status === 'not_found' && selected && !selected.fullField && ` ${T('race.teamOnly')}`}
          </p>
        </div>
      )}
    </div>
  )
}
