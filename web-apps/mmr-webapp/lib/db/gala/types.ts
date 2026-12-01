// ============================================================
// lib/db/gala/types.ts — server-side gala types + the error routes map to 4xx
//
// ⚠️ Server-only (lib/db/*). Client components import from lib/gala-shared.ts.
// ============================================================

import type { GalaOrderStatus, PriceType } from '@/lib/gala-shared'

/** Carries an HTTP status so withApiHandler turns it into a JSON 4xx. */
export class GalaError extends Error {
  status: number
  /** machine-readable reason the page can branch on (e.g. 'full', 'closed') */
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export interface GalaEventRow {
  id:                   number
  slug:                 string
  titleEn:              string
  titleZh:              string | null
  eventDate:            string
  registrationDeadline: string
  capacity:             number
  memberPrice:          number
  nonmemberPrice:       number
  maxGuests:            number
  status:               'draft' | 'open' | 'closed'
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
  total:             number | null
  stripeSessionId:   string | null
  checkoutExpiresAt: Date | null
  paidAt:            Date | null
  resumeEmailSentAt: Date | null
}

export interface GalaAttendeeRow {
  position:     number
  isRegistrant: boolean
  firstName:    string
  lastName:     string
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
