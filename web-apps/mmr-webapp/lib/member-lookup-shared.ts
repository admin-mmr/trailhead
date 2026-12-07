// ============================================================
// lib/member-lookup-shared.ts — "Find my member ID" (/member-lookup).
// Pure, client-safe: query parsing + masking. No DB, no secrets.
//
// Why masking: MemberID + last name is the ONLY check behind poll votes and
// gala member pricing, so this public page never shows a full ID for a typed
// name, and never a full name for a typed ID. The full ID only goes to the
// email address on file ("Email me").
// ============================================================

export const MEMBER_ID_RE = /^A\d{4}$/i

export const LOOKUP_LIMITS = { queryMax: 80, partMin: 2, results: 5 } as const

export type LookupQuery =
  | { kind: 'id'; memberId: string }
  | { kind: 'name'; first: string; last: string }

export type LookupParseError = 'too_short' | 'need_two_names'

/**
 * A member ID ("a0123" → "A0123"), or a first + last name (each ≥ 2 chars).
 * Names: the LAST word is the last name, everything before it the first name;
 * the DB search also tries the reverse order ("Wang Yi").
 */
export function parseLookupQuery(raw: string): LookupQuery | LookupParseError {
  const q = raw.trim().replace(/\s+/g, ' ').slice(0, LOOKUP_LIMITS.queryMax)
  if (MEMBER_ID_RE.test(q)) return { kind: 'id', memberId: q.toUpperCase() }
  const words = q.split(' ').filter(Boolean)
  if (words.length < 2) return q.length < LOOKUP_LIMITS.partMin ? 'too_short' : 'need_two_names'
  const last = words[words.length - 1]
  const first = words.slice(0, -1).join(' ')
  if (first.length < LOOKUP_LIMITS.partMin || last.length < LOOKUP_LIMITS.partMin) return 'too_short'
  return { kind: 'name', first, last }
}

/** "A0127" → "A0••7": enough to tell two records apart, useless as a credential. */
export function maskMemberId(id: string): string {
  return id.length < 3 ? '•••' : `${id.slice(0, 2)}${'•'.repeat(id.length - 3)}${id.slice(-1)}`
}

/** "Wei" → "W••" (an ID lookup must not turn an ID into a name). */
export function maskName(name: string): string {
  const n = name.trim()
  return n ? `${n[0]}${'•'.repeat(Math.max(2, Math.min(n.length - 1, 4)))}` : ''
}

/** "wei.chen@gmail.com" → "w•••@gmail.com" — tells a member WHICH address to check. */
export function maskEmail(email: string): string {
  const [user, domain] = email.trim().split('@')
  if (!user || !domain) return ''
  return `${user[0]}•••@${domain}`
}

/** One match as the browser sees it. `ref` is opaque (an HMAC), never the MemberID. */
export interface LookupMatch {
  ref:      string
  name:     string
  memberId: string
  district: string | null
  hasEmail: boolean
}
