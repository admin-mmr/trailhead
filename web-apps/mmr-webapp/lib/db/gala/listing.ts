// ============================================================
// lib/db/gala/listing.ts — "Event registration": which club events are taking
// registrations right now (home page section + member dashboard card).
// ============================================================

import type { RowDataPacket } from 'mysql2/promise'
import { unstable_cache } from 'next/cache'
import { pool } from '@/lib/db/connection'

/** A registrable club event, as linked from the home page and portal. Client-safe shape. */
export interface OpenRegistration {
  slug:      string
  titleEn:   string
  titleZh:   string | null
  /** YYYY-MM-DD (NY calendar date) */
  eventDate: string
  venueName: string | null
  /** UTC ISO — the soft close */
  closesAt:  string
}

/**
 * Real (never test-run) events whose registration is open now: `status='open'`
 * and before the soft close. A `draft` event (hidden page) or a closed one is
 * never linked, so flipping "Show page" in /admin/gala is what publishes it.
 */
export async function getOpenRegistrations(): Promise<OpenRegistration[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT slug, title_en, title_zh, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, venue_name,
            DATE_FORMAT(registration_closes_at, '%Y-%m-%dT%H:%i:%sZ') AS closes_at
       FROM gala_events
      WHERE status = 'open' AND is_test = 0 AND registration_closes_at > UTC_TIMESTAMP()
      ORDER BY event_date, id
      LIMIT 6`)
  return rows.map(r => ({
    slug:      String(r.slug),
    titleEn:   String(r.title_en),
    titleZh:   r.title_zh ?? null,
    eventDate: String(r.event_date),
    venueName: r.venue_name ?? null,
    closesAt:  String(r.closes_at),
  }))
}

/** Cache tag — admin show/hide/close calls revalidateTag() so the navbar updates at once. */
export const OPEN_REGISTRATIONS_TAG = 'open-registrations'

/**
 * Same list, cached for 5 minutes. The navbar renders on EVERY page; without
 * this each page view would cost a DB round-trip to Sweden.
 */
export const getOpenRegistrationsCached = unstable_cache(
  () => getOpenRegistrations(), ['open-registrations'], { revalidate: 300, tags: [OPEN_REGISTRATIONS_TAG] })
