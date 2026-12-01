// ============================================================
// lib/db/gala/event.ts — gala event lookup, seat counting, draft retention
// ============================================================

import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import type { GalaEventPublic } from '@/lib/gala-shared'
import { GalaError, type GalaEventRow } from './types'

type Queryable = Pool | PoolConnection

/** Today's calendar date in New York as YYYY-MM-DD (deadlines are NY dates). */
export function todayNY(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
}

const EVENT_COLUMNS = `
  id, slug, title_en, title_zh,
  DATE_FORMAT(event_date, '%Y-%m-%d')            AS event_date,
  DATE_FORMAT(registration_deadline, '%Y-%m-%d') AS registration_deadline,
  capacity, member_price, nonmember_price, max_guests, status`

function rowToEvent(r: RowDataPacket): GalaEventRow {
  return {
    id:                   Number(r.id),
    slug:                 String(r.slug),
    titleEn:              String(r.title_en),
    titleZh:              r.title_zh ?? null,
    eventDate:            String(r.event_date),
    registrationDeadline: String(r.registration_deadline),
    capacity:             Number(r.capacity),
    memberPrice:          Number(r.member_price),
    nonmemberPrice:       Number(r.nonmember_price),
    maxGuests:            Number(r.max_guests),
    status:               r.status,
  }
}

/** The event, or a 404 GalaError. Draft events are invisible to the public. */
export async function getGalaEvent(slug: string, db: Queryable = pool): Promise<GalaEventRow> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT ${EVENT_COLUMNS} FROM gala_events WHERE slug = ? LIMIT 1`,
    [slug]
  )
  const ev = rows[0] ? rowToEvent(rows[0]) : null
  if (!ev || ev.status === 'draft') throw new GalaError(404, 'Event not found')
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
        AND (o.status = 'paid'
             OR (o.status = 'checkout' AND o.checkout_expires_at > UTC_TIMESTAMP()))`,
    [eventId, excludeOrderId ?? '']
  )
  return Number(rows[0]?.n ?? 0)
}

/** Registration accepts checkouts: open status and on/before the NY deadline. */
export function isRegistrationOpen(ev: GalaEventRow, today: string = todayNY()): boolean {
  return ev.status === 'open' && today <= ev.registrationDeadline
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
    registrationDeadline: ev.registrationDeadline,
    capacity:             ev.capacity,
    seatsLeft:            Math.max(0, ev.capacity - seatsTaken),
    memberPrice:          ev.memberPrice,
    nonmemberPrice:       ev.nonmemberPrice,
    maxGuests:            ev.maxGuests,
    registrationOpen:     isRegistrationOpen(ev),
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
