// ============================================================
// lib/db/gala/members.ts — decide member vs non-member price per attendee
//
// An attendee gets the member price only when the MemberID they typed AND the
// last name match an active (or lifetime) member. Everything else pays the
// non-member price — a typo costs $10, it never blocks the registration.
// ============================================================

import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import type { MemberCheck } from '@/lib/gala-shared'

const PRICED_AS_MEMBER = new Set(['active', 'lifetime'])

export interface MemberClaim {
  memberId: string | null | undefined
  lastName: string
}

export interface MemberCheckResult {
  check:    MemberCheck
  /** set only when the ID + last name matched (whatever the status) */
  memberId: string | null
}

/** Same comparison the DB collation (utf8mb4_unicode_ci) makes: case- and accent-insensitive. */
function sameName(a: string, b: string): boolean {
  return a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0
}

export function normalizeMemberId(raw: string | null | undefined): string | null {
  const id = (raw ?? '').trim().toUpperCase()
  return id ? id : null
}

/**
 * Check every claim with ONE query. MemberID is compared with `IN (...)` on
 * the indexed column; the last name is compared in JS rather than wrapping the
 * column in LOWER()/TRIM() (CLAUDE.md: that drops the index).
 */
export async function checkMembers(claims: MemberClaim[]): Promise<MemberCheckResult[]> {
  const ids = Array.from(new Set(claims.map(c => normalizeMemberId(c.memberId)).filter(Boolean))) as string[]
  const found = new Map<string, { lastName: string; status: string }>()

  if (ids.length) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT MemberID, LastName, Status FROM members WHERE MemberID IN (${ids.map(() => '?').join(',')})`,
      ids
    )
    for (const r of rows) {
      found.set(String(r.MemberID).toUpperCase(), { lastName: String(r.LastName ?? ''), status: String(r.Status ?? '') })
    }
  }

  return claims.map(c => {
    const id = normalizeMemberId(c.memberId)
    if (!id) return { check: 'nonmember', memberId: null }
    const m = found.get(id)
    if (!m || !sameName(m.lastName, c.lastName)) return { check: 'unverified', memberId: null }
    return PRICED_AS_MEMBER.has(m.status)
      ? { check: 'member', memberId: id }
      : { check: 'inactive', memberId: id }
  })
}

export interface SessionMemberProfile {
  memberId:  string
  firstName: string
  lastName:  string
  email:     string
  wechatId:  string | null
  status:    string
}

/** The signed-in member's own row — the registrant's name comes from here, not the form. */
export async function getSessionMemberProfile(memberId: string): Promise<SessionMemberProfile | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT MemberID, FirstName, LastName, Email, WeChatID, Status FROM members WHERE MemberID = ? LIMIT 1',
    [memberId]
  )
  const r = rows[0]
  if (!r) return null
  return {
    memberId:  String(r.MemberID),
    firstName: String(r.FirstName ?? ''),
    lastName:  String(r.LastName ?? ''),
    email:     String(r.Email ?? ''),
    wechatId:  r.WeChatID ? String(r.WeChatID) : null,
    status:    String(r.Status ?? ''),
  }
}

/**
 * MemberIDs (from `memberIds`) already holding a seat at this event on another
 * order — paid, or in a live checkout. Used to stop the same member being
 * registered twice (e.g. by a friend and by themselves).
 */
export async function findAlreadyRegistered(
  eventId: number,
  memberIds: string[],
  excludeOrderId: string
): Promise<string[]> {
  if (!memberIds.length) return []
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT DISTINCT a.member_id
       FROM gala_attendees a
       JOIN gala_orders o ON o.order_id = a.order_id
      WHERE o.event_id = ?
        AND o.order_id <> ?
        AND a.member_id IN (${memberIds.map(() => '?').join(',')})
        AND (o.status = 'paid'
             OR (o.status = 'checkout' AND o.checkout_expires_at > UTC_TIMESTAMP()))`,
    [eventId, excludeOrderId, ...memberIds]
  )
  return rows.map(r => String(r.member_id))
}
