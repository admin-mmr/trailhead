// ============================================================
// lib/my-event-status.ts — "where do I stand for this event?" for one member.
// Client-safe (type-only import from lib/db). Used by the portal dashboard
// cards and /portal/registrations' "Open for registration" list, so both say
// the same thing.
// ============================================================

import type { MyEventRegistration } from '@/lib/db/my-history'

/** registered (paid) · guest (someone else paid for them) · waitlist · unpaid (saved draft) · none */
export type MyEventStatus = 'registered' | 'guest' | 'waitlist' | 'unpaid' | 'none'

const RANK: Record<MyEventStatus, number> = { registered: 4, guest: 3, waitlist: 2, unpaid: 1, none: 0 }

/** Best standing across every registration the member has for `slug`. A cancelled one counts as none. */
export function myEventStatus(slug: string, mine: MyEventRegistration[]): MyEventStatus {
  let best: MyEventStatus = 'none'
  for (const r of mine) {
    if (r.slug !== slug) continue
    const s: MyEventStatus =
      r.status === 'registered' ? (r.role === 'guest' ? 'guest' : 'registered')
      : r.status === 'waitlist' ? 'waitlist'
      : r.status === 'unpaid' ? 'unpaid'
      : 'none'
    if (RANK[s] > RANK[best]) best = s
  }
  return best
}

/** slug → status, for every open event. */
export function statusBySlug(slugs: string[], mine: MyEventRegistration[]): Record<string, MyEventStatus> {
  return Object.fromEntries(slugs.map(s => [s, myEventStatus(s, mine)]))
}
