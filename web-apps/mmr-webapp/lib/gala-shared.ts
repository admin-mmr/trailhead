// ============================================================
// lib/gala-shared.ts — client-safe gala registration types, limits and pricing
//
// Imported by BOTH the browser (cart page) and the server (lib/db/gala/*).
// Must stay free of server imports: pulling mysql2 into a client component
// breaks the bundle on 'net'/'tls' (see CLAUDE.md, calendar landmine).
//
// Pricing is a pure function so the page preview and the checkout total come
// from the same code. The server is still the authority: it re-verifies every
// member and recomputes at checkout; the client figure is display-only.
// ============================================================

import type { ChangeTotals, GalaRefundView } from './gala-refunds-shared'

export type GalaOrderStatus = 'draft' | 'checkout' | 'paid' | 'waitlist' | 'expired' | 'cancelled'
export type PriceType = 'member' | 'nonmember' | 'youth'

/**
 * A guest's age group, chosen on the form.
 *  adult  — 18 and over: member / non-member price
 *  youth  — 5 to under 18: the youth price, member or not
 *  under5 — no ticket needed; the form says so and never sends one
 */
export type AgeGroup = 'adult' | 'youth' | 'under5'
/** The groups that buy a ticket (what the API accepts). */
export const GALA_TICKET_AGES = ['adult', 'youth'] as const
export type TicketAge = typeof GALA_TICKET_AGES[number]

/**
 * Why an attendee got the price they did.
 *  member     — MemberID + last name matched an active (or lifetime) member
 *  nonmember  — no MemberID given
 *  unverified — a MemberID was given but did not match that last name
 *  inactive   — matched, but the membership is not active (renew for the member price)
 */
export type MemberCheck = 'member' | 'nonmember' | 'unverified' | 'inactive'

export const GALA_LIMITS = {
  nameMax:      100,
  emailMax:     255,
  wechatMax:    100,
  memberIdMax:  10,
  /** Upper bound on the extra contribution, so a typo can't charge $60,000. */
  donationMax:  10000,
} as const

/** Team affiliation choices, in the order the old Google Form listed them. */
export const GALA_TEAMS: { value: string; en: string; zh: string }[] = [
  { value: 'manhattan',    en: 'Manhattan',     zh: '曼哈顿' },
  { value: 'long_island',  en: 'Long Island',   zh: '长岛' },
  { value: 'great_neck',   en: 'Great Neck',    zh: '大颈' },
  { value: 'queens',       en: 'Queens',        zh: '昆西' },
  { value: 'brooklyn',     en: 'Brooklyn',      zh: '布鲁克林' },
  { value: 'new_jersey',   en: 'New Jersey',    zh: '新泽西' },
  { value: 'jersey_city',  en: 'Jersey City',   zh: '泽西城' },
  { value: 'westchester',  en: 'Westchester',   zh: '威郡' },
  { value: 'connecticut',  en: 'Connecticut',   zh: '康州' },
  { value: 'other',        en: 'Other',         zh: '其他' },
]
export const GALA_TEAM_VALUES = GALA_TEAMS.map(t => t.value)

/**
 * A member's `members.District` → the gala Team choice, or '' when it doesn't
 * map (blank/unknown districts leave the field for the person to pick).
 * Districts use the same area names; prod also has "New Jersey (excl. JC)",
 * so a parenthetical note is dropped before comparing.
 */
export function teamFromDistrict(district: string | null | undefined): string {
  const d = (district ?? '').replace(/\(.*?\)/g, '').trim().toLowerCase()
  if (!d) return ''
  return GALA_TEAMS.find(t => t.en.toLowerCase() === d || t.value === d)?.value ?? ''
}

export interface GalaEventPublic {
  slug:                 string
  titleEn:              string
  titleZh:              string | null
  eventDate:            string   // YYYY-MM-DD
  /** wall-clock times in New York, 'HH:MM' (24h); null when not set */
  startTime:            string | null
  endTime:              string | null
  venueName:            string | null
  venueAddress:         string | null
  /** link to last year's photos — already checked to be http(s) */
  highlightsUrl:        string | null
  /** SOFT close (UTC ISO). After it, only drafts created before it can still pay. */
  closesAt:             string
  capacity:             number
  seatsLeft:            number
  memberPrice:          number
  nonmemberPrice:       number
  /** guests aged 5 to under 18 */
  youthPrice:           number
  maxGuests:            number
  /** new registrations accepted: status 'open' and before closesAt */
  registrationOpen:     boolean
  /** HARD close by an admin: nothing unpaid can be paid any more */
  hardClosed:           boolean
  /** TEST RUN: payment is simulated, nothing is charged, registrations are not real */
  isTest:               boolean
  /** last moment (UTC ISO) a paid registration may be cancelled; null = cancellations off */
  cancelDeadline:       string | null
  /** cancelling / removing guests is allowed right now */
  canCancel:            boolean
}

/** Seats left is only shown at or below this — a big number makes people wait (tester feedback). */
export const GALA_LOW_SEATS = 20

export interface CartAttendeeInput {
  firstName: string
  lastName:  string
  /** optional — where the guest's own confirmation goes */
  email?:    string | null
  memberId?: string | null
  /** default 'adult' */
  ageGroup?: TicketAge
}

export interface CartInput {
  firstName: string
  lastName:  string
  email:     string
  wechatId?: string | null
  team?:     string | null
  /** registrant's own MemberID — ignored when signed in (the session decides) */
  memberId?: string | null
  guests:    CartAttendeeInput[]
  donation:  number
  /** editing a PAID registration: already-paid guests to remove in this same edit */
  removeGuests?: { orderId: string; position: number }[]
}

export interface PricedAttendee {
  position:     number
  isRegistrant: boolean
  firstName:    string
  lastName:     string
  email?:       string | null
  /** verified MemberID only; null for non-members and failed checks */
  memberId:     string | null
  check:        MemberCheck
  priceType:    PriceType
  price:        number
}

export interface GalaCartView {
  orderId:     string
  status:      GalaOrderStatus
  /** this cart may still be paid (open, or a late check-in after a soft close) */
  canPay:      boolean
  isTopUp:     boolean
  firstName:   string
  lastName:    string
  email:       string
  wechatId:    string | null
  team:        string | null
  attendees:   PricedAttendee[]
  memberCount: number
  nonmemberCount: number
  youthCount:  number
  ticketTotal: number
  donation:    number
  total:       number
  /** editing a paid registration: paid guests this edit removes (still attending until it settles) */
  removals:    { orderId: string; position: number; firstName: string; lastName: string; price: number }[]
  /** editing a paid registration: how the edit settles (null for a first registration) */
  change:      ChangeTotals | null
}

export interface GalaPaidOrderView {
  orderId:   string
  paidAt:    string | null
  isTopUp:   boolean
  firstName: string
  lastName:  string
  email:     string
  wechatId:  string | null
  team:      string | null
  /** people still attending (cancelled ones are left out) */
  attendees: { position: number; isRegistrant: boolean; firstName: string; lastName: string; priceType: PriceType; price: number }[]
  ticketTotal: number
  donation:  number
  total:     number
}

export interface GalaCartResponse {
  event:      GalaEventPublic
  signedIn:   boolean
  /** signed-in member's own details, to prefill a new cart */
  me?:        { memberId: string; firstName: string; lastName: string; email: string; wechatId: string | null; active: boolean
                /** gala Team from their District ('' when it doesn't map) */
                team: string }
  cart:       GalaCartView | null
  paidOrders: GalaPaidOrderView[]
  /** the caller had an unpaid registration that a hard close expired */
  expiredOrder: boolean
  /** refunds already made on this registration (guests removed) */
  refunds:    GalaRefundView[]
  /** present only when this request created an anonymous cart */
  resumeToken?: string
}

/** Round to cents without float drift (0.1 + 0.2 problems on totals). */
export function toCents(amount: number): number {
  return Math.round(amount * 100)
}

/**
 * Price one attendee. A youth (5 to under 18) pays the youth price whatever
 * their membership; otherwise only a verified active member gets the member price.
 */
export function priceFor(check: MemberCheck, prices: { member: number; nonmember: number; youth: number },
                         age: TicketAge = 'adult'): {
  priceType: PriceType
  price: number
} {
  if (age === 'youth') return { priceType: 'youth', price: prices.youth }
  return check === 'member'
    ? { priceType: 'member', price: prices.member }
    : { priceType: 'nonmember', price: prices.nonmember }
}

/** Totals for a priced cart. Integer cents internally so the sum is exact. */
export function cartTotals(attendees: { priceType: PriceType; price: number }[], donation: number): {
  memberCount: number
  nonmemberCount: number
  youthCount: number
  ticketTotal: number
  total: number
} {
  const ticketCents = attendees.reduce((s, a) => s + toCents(a.price), 0)
  const donationCents = toCents(Math.max(0, donation || 0))
  return {
    memberCount:    attendees.filter(a => a.priceType === 'member').length,
    nonmemberCount: attendees.filter(a => a.priceType === 'nonmember').length,
    youthCount:     attendees.filter(a => a.priceType === 'youth').length,
    ticketTotal:    ticketCents / 100,
    total:          (ticketCents + donationCents) / 100,
  }
}

/** Event prices in the shape priceFor() takes. */
export function eventPrices(ev: { memberPrice: number; nonmemberPrice: number; youthPrice: number }) {
  return { member: ev.memberPrice, nonmember: ev.nonmemberPrice, youth: ev.youthPrice }
}

/** Stored price type → the label shown on the page, in emails and in admin. */
export function priceTypeLabel(p: PriceType): { en: string; zh: string } {
  return p === 'member' ? { en: 'Member', zh: '会员' }
       : p === 'youth'  ? { en: 'Youth (5–17)', zh: '青少年（5–17岁）' }
       :                  { en: 'Non-member', zh: '非会员' }
}

/** localStorage key for an anonymous cart's resume token. */
export function galaTokenKey(slug: string): string {
  return `gala:${slug}:token`
}

// Cancellation / edit pricing lives in its own file (300-line rule); re-exported
// so every caller keeps importing from '@/lib/gala-shared'.
export * from './gala-refunds-shared'
