'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { MemberCheck } from '@/lib/gala-shared'

export interface CheckClaim { memberId: string; lastName: string }

/** Debounce before asking the server, so we check once the person stops typing. */
export const CHECK_DEBOUNCE_MS = 400

const keyOf = (c: CheckClaim) => `${c.memberId.trim().toUpperCase()}|${c.lastName.trim().toLowerCase()}`

/**
 * Check what a row's price will be from what is typed right now:
 *  - no member ID         → 'nonmember' (no request)
 *  - ID but no last name  → undefined (nothing to check yet)
 *  - ID + last name       → the server's answer, cached per pair; undefined while pending
 */
export function localCheck(c: CheckClaim, cache: Map<string, MemberCheck>): MemberCheck | undefined {
  if (!c.memberId.trim()) return 'nonmember'
  if (!c.lastName.trim()) return undefined
  return cache.get(keyOf(c))
}

/**
 * Live member-price check for the form (tester feedback: warn about a wrong
 * ID / last name as soon as it is typed, not at payment). Returns one check
 * per claim, in order, plus whether any is still being checked. Network
 * errors leave rows unchecked; the save and checkout re-check anyway.
 */
export function useMemberChecks(slug: string, claims: CheckClaim[]) {
  const cache = useRef(new Map<string, MemberCheck>())
  const teams = useRef(new Map<string, string>())   // gala Team per matched pair
  const [version, setVersion] = useState(0)   // bump to re-render after the cache fills

  const missing = claims.filter(c => c.memberId.trim() && c.lastName.trim() && !cache.current.has(keyOf(c)))
  const missingKey = missing.map(keyOf).join(',')

  useEffect(() => {
    if (!missingKey) return
    const todo = missing
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/gala/${slug}/check-members`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ people: todo.map(c => ({ memberId: c.memberId.trim(), lastName: c.lastName.trim() })) }),
        })
        const d = await res.json().catch(() => null) as { ok?: boolean; checks?: MemberCheck[]; teams?: (string | null)[] } | null
        if (cancelled || !res.ok || !d?.ok || !Array.isArray(d.checks) || d.checks.length !== todo.length) return
        todo.forEach((c, i) => {
          cache.current.set(keyOf(c), d.checks![i])
          const team = d.teams?.[i]
          if (team) teams.current.set(keyOf(c), team)
        })
        setVersion(v => v + 1)
      } catch { /* leave unchecked */ }
    }, CHECK_DEBOUNCE_MS)
    return () => { cancelled = true; clearTimeout(timer) }
    // `missing` is derived from missingKey; listing it would refire every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, missingKey])

  return useMemo(() => {
    const checks = claims.map(c => localCheck(c, cache.current))
    /** gala Team for each claim whose ID + last name matched ('' otherwise) */
    const teamFor = claims.map(c => (c.memberId.trim() && c.lastName.trim() ? teams.current.get(keyOf(c)) : undefined) ?? '')
    return { checks, teams: teamFor, pending: missing.length > 0 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claims.map(keyOf).join(','), version, missingKey])
}
