// ============================================================
// lib/db/gala/types.ts — server-side gala types + the error routes map to 4xx
//
// ⚠️ Server-only (lib/db/*). Client components import from lib/gala-shared.ts.
// ============================================================

import type { GalaOrderStatus, PriceType } from '@/lib/gala-shared'

/**
 * Carries an HTTP status so the route turns it into a JSON 4xx. Every message
 * is written in both languages: the page shows `zh` or `en` to match the
 * site's language switch. `message` is the English text (logs, tests).
 */
export class GalaError extends Error {
  status: number
  /** machine-readable reason the page can branch on (e.g. 'full', 'closed') */
  code?: string
  zh: string
  constructor(status: number, text: { en: string; zh: string }, code?: string) {
    super(text.en)
    this.status = status
    this.code = code
    this.zh = text.zh
  }
}

export interface GalaEventRow {
  id:                   number
  slug:                 string
  titleEn:              string
  titleZh:              string | null
  eventDate:            string
  /** wall-clock times in New York, 'HH:MM' (24h); null when not set */
  startTime:            string | null
  endTime:              string | null
  venueName:            string | null
  venueAddress:         string | null
  /** link to last year's photos — already checked to be http(s) */
  highlightsUrl:        string | null
  /** SOFT close, UTC ISO */
  closesAt:             string
  capacity:             number
  memberPrice:          number
  nonmemberPrice:       number
  youthPrice:           number
  maxGuests:            number
  status:               'draft' | 'open' | 'closed'
  /** rehearsal event: simulated payment, no money, everything marked TEST */
  isTest:               boolean
  /** UTC ISO; null = cancellations off */
  cancelDeadline:       string | null
}

export interface GalaOrderRow {
  orderId:           string
  eventId:           number
  parentOrderId:     string | null
  ownerMemberId:     string | null
  status:            GalaOrderStatus
  firstName:         string
  lastName:          string
  email:             string
  wechatId:          string | null
  team:              string | null
  donation:          number
  ticketTotal:       number | null
  /** removed guests' ticket value that paid part of this order (an edit) */
  creditAmount:      number
  total:             number | null
  stripeSessionId:   string | null
  /** UTC ISO strings (formatted in SQL so the host time zone can't shift them) */
  checkoutExpiresAt: string | null
  paidAt:            string | null
  createdAt:         string
}

export interface GalaAttendeeRow {
  position:     number
  isRegistrant: boolean
  firstName:    string
  lastName:     string
  /** guest's own email (optional); NULL for the registrant, whose address is on the order */
  email:        string | null
  memberId:     string | null
  priceType:    PriceType
  price:        number
}

/** Who is asking: a signed-in member, or the holder of an anonymous resume token. */
export interface GalaCaller {
  memberId: string | null
  /** raw token from the client; only its SHA-256 is ever stored or queried */
  token:    string | null
}

/** Statuses that make an order the caller's current, editable cart. */
export const OPEN_STATUSES: GalaOrderStatus[] = ['draft', 'checkout', 'waitlist']
