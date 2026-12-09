// ============================================================
// lib/db/member-lookup.ts — "Find my member ID" (public, no login).
//
// search → masked matches (see lib/member-lookup-shared.ts for why).
// email  → re-runs the SAME search, finds the match whose opaque `ref` the
//          browser sent back, and mails the full ID to the address on file.
//          The browser never holds a MemberID it didn't type, and there is no
//          endpoint that takes a MemberID and mails it.
// ============================================================

import { createHmac } from 'crypto'
import type { RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { sendEmail } from '@/lib/email/client'
import { EMAIL_TYPES } from '@/lib/email/registry'
import { memberIdLookupEmailHtml } from '@/lib/email/templates'
import {
  LOOKUP_LIMITS, maskEmail, maskMemberId, maskName,
  type LookupMatch, type LookupQuery,
} from '@/lib/member-lookup-shared'

/** One email per member per window — the form is public. */
export const LOOKUP_EMAIL_COOLDOWN_MIN = 10

interface Row {
  MemberID:   string
  FirstName:  string | null
  LastName:   string | null
  District:   string | null
  Email:      string | null
  Status:     string | null
  Expiration: string | null
}

/** Stable, unguessable handle for one member. AUTH_SECRET keys it so it can't be computed offline. */
export function lookupRef(memberId: string): string {
  const key = process.env.AUTH_SECRET || 'member-lookup-dev'
  return createHmac('sha256', key).update(`member-lookup:${memberId}`).digest('hex').slice(0, 20)
}

const likeEscape = (s: string) => s.replace(/[\\%_]/g, c => `\\${c}`)

/**
 * Prefix match on both names, in either order ("Yi Wang" / "Wang Yi"). The
 * first name also matches after "(" or a space, for records like "David (Yi)".
 * No LOWER()/TRIM() on the columns — utf8mb4_unicode_ci is already
 * case-insensitive, and wrapping kills the index (CLAUDE.md).
 */
async function findRows(q: LookupQuery): Promise<Row[]> {
  const cols = `MemberID, FirstName, LastName, District, Email, Status,
                DATE_FORMAT(Expiration, '%Y-%m-%d') AS Expiration`
  if (q.kind === 'id') {
    const [rows] = await pool.execute<RowDataPacket[]>(`SELECT ${cols} FROM members WHERE MemberID = ? LIMIT 1`, [q.memberId])
    return rows as Row[]
  }
  const firstLike = (f: string) => [`${likeEscape(f)}%`, `%(${likeEscape(f)}%`, `% ${likeEscape(f)}%`]
  const pair = `(LastName LIKE ? AND (FirstName LIKE ? OR FirstName LIKE ? OR FirstName LIKE ?))`
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${cols} FROM members
      WHERE ${pair} OR ${pair}
      ORDER BY (Status = 'active') DESC, LastName, FirstName
      LIMIT ${LOOKUP_LIMITS.results}`,
    [`${likeEscape(q.last)}%`, ...firstLike(q.first), `${likeEscape(q.first)}%`, ...firstLike(q.last)])
  return rows as Row[]
}

/**
 * Masked matches. A name query shows the stored name (the caller typed it)
 * with a masked ID; an ID query shows the ID (typed) with a masked name.
 */
export async function searchMemberLookup(q: LookupQuery): Promise<LookupMatch[]> {
  const rows = await findRows(q)
  return rows.map(r => {
    const first = (r.FirstName ?? '').trim()
    const last  = (r.LastName ?? '').trim()
    return {
      ref:      lookupRef(r.MemberID),
      name:     q.kind === 'id' ? `${maskName(first)} ${maskName(last)}`.trim() : `${first} ${last}`.trim(),
      memberId: q.kind === 'id' ? r.MemberID : maskMemberId(r.MemberID),
      district: r.District?.trim() || null,
      hasEmail: !!r.Email?.trim(),
    }
  })
}

export type LookupEmailResult =
  | { ok: true; sentTo: string }
  | { ok: false; code: 'not_found' | 'no_email' | 'send_failed' }

/**
 * Mail the member their ID at the address on file. A repeat inside the
 * cooldown is reported as sent (same masked address) without sending again,
 * so the form can't be used to flood someone's inbox.
 */
export async function emailMemberLookup(q: LookupQuery, ref: string): Promise<LookupEmailResult> {
  const row = (await findRows(q)).find(r => lookupRef(r.MemberID) === ref)
  if (!row) return { ok: false, code: 'not_found' }
  const email = row.Email?.trim()
  if (!email) return { ok: false, code: 'no_email' }

  const [recent] = await pool.execute<RowDataPacket[]>(
    `SELECT 1 FROM notification_log
      WHERE MemberID = ? AND email_type = ?
        AND status = 'sent' AND created_at > UTC_TIMESTAMP() - INTERVAL ${LOOKUP_EMAIL_COOLDOWN_MIN} MINUTE
      LIMIT 1`, [row.MemberID, EMAIL_TYPES.member_id_lookup])
  if (recent.length === 0) {
    try {
      await sendEmail({
        to:        email,
        subject:   `Your MMR member ID · 您的岚山会员号`,
        html:      memberIdLookupEmailHtml({
          firstName: (row.FirstName ?? '').trim() || 'there',
          lastName:  (row.LastName ?? '').trim(),
          memberId:  row.MemberID,
          district:  row.District?.trim() || null,
          status:    (row.Status ?? '').toLowerCase(),
          expiresAt: row.Expiration,
          email,
        }),
        emailType: EMAIL_TYPES.member_id_lookup,
        memberId:  row.MemberID,
      })
    } catch {
      // sendEmail already wrote a 'failed' notification_log row with the reason
      // (visible in /admin/emails); tell the visitor instead of a bare 500.
      return { ok: false, code: 'send_failed' }
    }
  }
  return { ok: true, sentTo: maskEmail(email) }
}
