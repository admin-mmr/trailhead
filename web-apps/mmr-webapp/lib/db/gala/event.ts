// ============================================================
// lib/db/gala/event.ts — gala event lookup, seat counting, draft retention
// ============================================================

import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { isSafeHttpUrl } from '@/lib/safe-url'
import { GALA_REFUNDS_ENABLED, type GalaEventPublic } from '@/lib/gala-shared'
import { GalaError, type GalaEventRow } from './types'

type Queryable = Pool | PoolConnection

/** Today's calendar date in New York as YYYY-MM-DD (deadlines are NY dates). */
export function todayNY(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
}

export const EVENT_COLUMNS = `
  id, slug, title_en, title_zh,
  DATE_FORMAT(event_date, '%Y-%m-%d')            AS event_date,
  TIME_FORMAT(start_time, '%H:%i') AS start_time, TIME_FORMAT(end_time, '%H:%i') AS end_time,
  venue_name, venue_address, highlights_url,
  DATE_FORMAT(registration_closes_at, '%Y-%m-%dT%H:%i:%sZ') AS registration_closes_at,
  DATE_FORMAT(cancel_deadline, '%Y-%m-%dT%H:%i:%sZ')        AS cancel_deadline,
  capacity, member_price, nonmember_price, youth_price, max_guests, status, is_test`

export function rowToEvent(r: RowDataPacket): GalaEventRow {
  return {
    id:                   Number(r.id),
    slug:                 String(r.slug),
    titleEn:              String(r.title_en),
    titleZh:              r.title_zh ?? null,
    eventDate:            String(r.event_date),
    startTime:            r.start_time ?? null,
    endTime:              r.end_time ?? null,
    venueName:            r.venue_name ?? null,
    venueAddress:         r.venue_address ?? null,
    // DB-sourced href: only http(s) ever reaches an <a> (CLAUDE.md, safe-url.ts)
    highlightsUrl:        isSafeHttpUrl(r.highlights_url) ? r.highlights_url : null,
    closesAt:             String(r.registration_closes_at),
    capacity:             Number(r.capacity),
    memberPrice:          Number(r.member_price),
    nonmemberPrice:       Number(r.nonmember_price),
    youthPrice:           Number(r.youth_price),
    maxGuests:            Number(r.max_guests),
    status:               r.status,
    isTest:               Number(r.is_test) === 1,
    cancelDeadline:       r.cancel_deadline ?? null,
  }
}

/** The event, or a 404 GalaError. Draft events are invisible to the public. */
export async function getGalaEvent(slug: string, db: Queryable = pool): Promise<GalaEventRow> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT ${EVENT_COLUMNS} FROM gala_events WHERE slug = ? LIMIT 1`,
    [slug]
  )
  const ev = rows[0] ? rowToEvent(rows[0]) : null
  if (!ev || ev.status === 'draft') throw new GalaError(404, { en: 'Event not found', zh: '找不到此活动。' })
  return ev
}

/** Lock the event row so concurrent checkouts are serialised on seat counting. */
export async function lockGalaEvent(conn: PoolConnection, eventId: number): Promise<void> {
  await conn.execute('SELECT id FROM gala_events WHERE id = ? FOR UPDATE', [eventId])
}

/**
 * Seats taken = attendees on paid orders + attendees on checkouts that are
 * still live (Stripe session not yet expired). Drafts and waitlist hold nothing.
 * `excludeOrderId` leaves the caller's own order out, so re-entering checkout
 * does not count the same people twice.
 */
export async function countSeatsTaken(
  db: Queryable,
  eventId: number,
  excludeOrderId: string | null = null
): Promise<number> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS n
       FROM gala_attendees a
       JOIN gala_orders o ON o.order_id = a.order_id
      WHERE o.event_id = ?
        AND o.order_id <> ?
        AND a.cancelled_at IS NULL
        AND (o.status = 'paid'
             OR (o.status = 'checkout' AND o.checkout_expires_at > UTC_TIMESTAMP()))`,
    [eventId, excludeOrderId ?? '']
  )
  return Number(rows[0]?.n ?? 0)
}

/**
 * New registrations are accepted: status 'open' and before the SOFT close.
 * (status 'closed' is the HARD close.)
 */
export function isRegistrationOpen(ev: GalaEventRow, now: Date = new Date()): boolean {
  return ev.status === 'open' && now.getTime() < Date.parse(ev.closesAt)
}

/**
 * May this unpaid order still be edited and paid?
 *   • registration open → yes
 *   • after the SOFT close → only a draft created BEFORE the close (late
 *     check-in), and only until the event day
 *   • HARD close (status 'closed') or an expired order → never
 */
export function canPayOrder(
  ev: GalaEventRow, order: { createdAt: string; status: string }, now: Date = new Date()
): boolean {
  if (ev.status !== 'open' || order.status === 'expired' || order.status === 'paid') return false
  if (isRegistrationOpen(ev, now)) return true
  return Date.parse(order.createdAt) < Date.parse(ev.closesAt) && todayNY(now) <= ev.eventDate
}

/**
 * May a PAID registration be cancelled (or guests removed) right now? Only
 * when an admin has set a cancel deadline, before it, and never after the
 * event day. Always false while refunds are off (GALA_REFUNDS_ENABLED, 12-07).
 */
export function canCancelNow(ev: GalaEventRow, now: Date = new Date()): boolean {
  if (!GALA_REFUNDS_ENABLED || !ev.cancelDeadline || ev.status === 'draft') return false
  return now.getTime() < Date.parse(ev.cancelDeadline) && todayNY(now) <= ev.eventDate
}

/** Carts can be edited until the event itself (drafts are kept until then). */
export function isCartEditable(ev: GalaEventRow, today: string = todayNY()): boolean {
  return ev.status !== 'draft' && today <= ev.eventDate
}

export function toPublicEvent(ev: GalaEventRow, seatsTaken: number): GalaEventPublic {
  return {
    slug:                 ev.slug,
    titleEn:              ev.titleEn,
    titleZh:              ev.titleZh,
    eventDate:            ev.eventDate,
    startTime:            ev.startTime,
    endTime:              ev.endTime,
    venueName:            ev.venueName,
    venueAddress:         ev.venueAddress,
    highlightsUrl:        ev.highlightsUrl,
    closesAt:             ev.closesAt,
    capacity:             ev.capacity,
    seatsLeft:            Math.max(0, ev.capacity - seatsTaken),
    memberPrice:          ev.memberPrice,
    nonmemberPrice:       ev.nonmemberPrice,
    youthPrice:           ev.youthPrice,
    maxGuests:            ev.maxGuests,
    registrationOpen:     isRegistrationOpen(ev),
    hardClosed:           ev.status === 'closed',
    isTest:               ev.isTest,
    cancelDeadline:       ev.cancelDeadline,
    canCancel:            canCancelNow(ev),
  }
}

export async function getPublicEvent(slug: string): Promise<GalaEventPublic> {
  const ev = await getGalaEvent(slug)
  return toPublicEvent(ev, await countSeatsTaken(pool, ev.id))
}

/**
 * Drafts are kept until the event day, then dropped (attendees cascade).
 * Paid orders are never touched. Called lazily from the cart read path, so no
 * scheduler is needed; returns the number of orders removed.
 */
export async function purgeStaleDrafts(ev: GalaEventRow, today: string = todayNY()): Promise<number> {
  if (today <= ev.eventDate) return 0
  const [res] = await pool.execute(
    `DELETE FROM gala_orders
      WHERE event_id = ? AND status IN ('draft','waitlist','checkout')`,
    [ev.id]
  )
  return Number((res as { affectedRows?: number }).affectedRows ?? 0)
}
