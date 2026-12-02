/**
 * email-log.ts — read side of notification_log for the admin "Emails" page.
 *
 * Answers "what did this member receive, and did it go out?". Every webapp
 * send is logged (lib/email/client.ts + sendTracked); emails the Flask admin
 * sends through Apps Script directly are NOT in here.
 */

import type { RowDataPacket } from 'mysql2'
import { pool } from './connection'

export interface EmailLogRow {
  sentAtUtc:  string          // 'YYYY-MM-DD HH:MM:SS', UTC
  emailType:  string
  stage:      string | null
  recipient:  string
  subject:    string | null
  status:     'sent' | 'failed' | 'skipped'
  error:      string | null
  memberId:   string | null
  memberName: string | null
  /** 'gas' | 'acs' — NULL for rows before MIGRATION_V043. */
  provider:          string | null
  providerMessageId: string | null
}

export interface EmailLogResult {
  rows:    EmailLogRow[]
  /** The member the query resolved to, if any (so the page can say who). */
  member:  { memberId: string; name: string; email: string | null } | null
}

const MEMBER_ID = /^[A-Za-z]\d{3,5}$/
export const EMAIL_LOG_LIMIT = 200

/**
 * q = member ID (A0001), an email address, or '' for the latest sends.
 * A member lookup also matches mail sent to their address without a MemberID
 * (gala confirmations, password resets typed in by address).
 */
export async function searchEmailLog(q: string): Promise<EmailLogResult> {
  const query = q.trim()
  let member: EmailLogResult['member'] = null
  let where = '1 = 1'
  const params: (string | number)[] = []

  if (query) {
    const [found] = await pool.execute<RowDataPacket[]>(
      MEMBER_ID.test(query)
        ? `SELECT MemberID, FirstName, LastName, Email FROM members WHERE MemberID = ? LIMIT 1`
        : `SELECT MemberID, FirstName, LastName, Email FROM members WHERE Email = ? LIMIT 1`,
      [query],
    )
    if (found[0]) {
      member = {
        memberId: found[0].MemberID,
        name:     `${found[0].FirstName ?? ''} ${found[0].LastName ?? ''}`.trim(),
        email:    found[0].Email || null,
      }
      where = member.email ? '(n.MemberID = ? OR n.recipient = ?)' : 'n.MemberID = ?'
      params.push(member.memberId)
      if (member.email) params.push(member.email)
    } else {
      // Not a member: plain address (or a member ID with no row — matches nothing)
      where = MEMBER_ID.test(query) ? 'n.MemberID = ?' : 'n.recipient = ?'
      params.push(query)
    }
  }

  const select = (providerCols: string) => `
     SELECT DATE_FORMAT(n.created_at, '%Y-%m-%d %H:%i:%s') AS sentAtUtc,
            n.email_type AS emailType, n.stage, n.recipient, n.subject, n.status, n.error,
            ${providerCols},
            n.MemberID AS memberId,
            NULLIF(TRIM(CONCAT(COALESCE(m.FirstName, ''), ' ', COALESCE(m.LastName, ''))), '') AS memberName
       FROM notification_log n
       LEFT JOIN members m ON m.MemberID = n.MemberID
      WHERE ${where}
      ORDER BY n.created_at DESC, n.id DESC
      LIMIT ${EMAIL_LOG_LIMIT}`

  let rows: RowDataPacket[]
  try {
    ;[rows] = await pool.execute<RowDataPacket[]>(
      select('n.provider, n.provider_message_id AS providerMessageId'), params)
  } catch (err) {
    // MIGRATION_V043 not applied yet — the page still works, without "via …".
    if ((err as { code?: string })?.code !== 'ER_BAD_FIELD_ERROR') throw err
    ;[rows] = await pool.execute<RowDataPacket[]>(
      select('NULL AS provider, NULL AS providerMessageId'), params)
  }
  return { rows: rows as EmailLogRow[], member }
}
