// ============================================================
// lib/db/family-self.ts — an active FAMILY member adds a person to their own
// family from the portal (decided 12-08: active at once, no admin approval).
//
// The new person inherits the family's Status / Expiration / payment fields,
// exactly like the Flask admin's /api/members/family/add-member.
//
// An email that already has a member record is MOVED into the family
// (decided 12-08), but only when it can't be used to take someone's record:
//  - the typed first + last name must match that record (either order)
//  - they must not already belong to another family
//  - their own membership must not run past the family's (moving would
//    shorten it — lifetime members included)
// Anything else → 'contact_admin', with no detail about the record.
// ============================================================

import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { createNewMember } from '@/lib/db/members'
import { FAMILY_MAX, type AddFamilyInput, type MyFamily } from '@/lib/family-shared'

interface Adder {
  MemberID: string; Email: string | null; Type: string | null; Status: string | null
  FamilyID: string | null; Expiration: string | null; District: string | null
}

export type AddFamilyError = 'not_family' | 'not_active' | 'full' | 'already_in_family' | 'other_family' | 'contact_admin'
export type AddFamilyResult =
  | { ok: true; memberId: string; mode: 'created' | 'moved' }
  | { ok: false; code: AddFamilyError }

const fam = (id: string | null | undefined) => (id ?? '').trim()

async function getAdder(memberId: string): Promise<Adder | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT MemberID, Email, Type, Status, FamilyID, District,
            DATE_FORMAT(Expiration, '%Y-%m-%d') AS Expiration
       FROM members WHERE MemberID = ? LIMIT 1`, [memberId])
  return (rows[0] as Adder | undefined) ?? null
}

/** Why this member can't add anyone, or null when they can (ignoring the size cap). */
function blocker(a: Adder | null): 'not_family' | 'not_active' | null {
  if (!a || a.Type !== 'Family' || !fam(a.FamilyID)) return 'not_family'
  if ((a.Status ?? '').toLowerCase() !== 'active') return 'not_active'
  return null
}

async function familyRows(familyId: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT MemberID, FirstName, LastName, District FROM members WHERE FamilyID = ? ORDER BY MemberID`, [familyId])
  return rows
}

/** The member's family as the portal shows it — scoped to the SESSION member's own FamilyID. */
export async function getMyFamily(memberId: string): Promise<MyFamily> {
  const a = await getAdder(memberId)
  const block = blocker(a)
  if (!a || block === 'not_family') {
    return { canAdd: false, reason: 'not_family', familyId: null, expiration: null, members: [] }
  }
  const rows = await familyRows(fam(a.FamilyID))
  const full = rows.length >= FAMILY_MAX
  return {
    canAdd:     !block && !full,
    reason:     block ?? (full ? 'full' : null),
    familyId:   fam(a.FamilyID),
    expiration: a.Expiration,
    members:    rows.map(r => ({
      memberId:  String(r.MemberID),
      firstName: (r.FirstName ?? '').trim(),
      lastName:  (r.LastName ?? '').trim(),
      district:  r.District?.trim() || null,
      isMe:      r.MemberID === memberId,
    })),
  }
}

const norm = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/** Typed name matches the record, in either order ("Jason Wang" / "Wang Jason"). */
export function namesMatch(typed: { firstName: string; lastName: string }, rec: { FirstName: string | null; LastName: string | null }) {
  const f = norm(typed.firstName), l = norm(typed.lastName), rf = norm(rec.FirstName), rl = norm(rec.LastName)
  if (!f || !l || !rf || !rl) return false
  return (f === rf && l === rl) || (f === rl && l === rf)
}

/**
 * Lock the family's rows, re-check the cap, copy the adder's membership onto
 * `targetId`, and log it — one transaction. @internal_proc lets the write
 * past members_before_update (Expiration is trigger-protected).
 */
async function attach(conn: PoolConnection, adder: Adder, targetId: string, district: string, mode: 'created' | 'moved'): Promise<boolean> {
  const familyId = fam(adder.FamilyID)
  await conn.beginTransaction()
  try {
    const [locked] = await conn.query<RowDataPacket[]>(
      'SELECT MemberID FROM members WHERE FamilyID = ? FOR UPDATE', [familyId])
    if (locked.length >= FAMILY_MAX) { await conn.rollback(); return false }
    await conn.query('SET @internal_proc = 1')
    await conn.execute(
      `UPDATE members t JOIN members s ON s.MemberID = ?
          SET t.FamilyID = s.FamilyID, t.Type = 'Family', t.Status = s.Status, t.Expiration = s.Expiration,
              t.MembershipFeePaid = s.MembershipFeePaid, t.PaymentDate = s.PaymentDate,
              t.PaymentTransaction = s.PaymentTransaction,
              t.District = CASE WHEN t.District IS NULL OR t.District = '' THEN ? ELSE t.District END,
              t.UpdatedAt = UTC_TIMESTAMP()
        WHERE t.MemberID = ?`,
      [adder.MemberID, district || null, targetId])
    await conn.query('SET @internal_proc = NULL')
    await conn.execute(
      `INSERT INTO activity_log (LogID, Timestamp, MemberID, Email, Action, State)
       VALUES (?, NOW(), ?, ?, 'member_family_add_self', ?)`,
      [`AL-${Date.now()}-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`,
       targetId, adder.Email, `by=${adder.MemberID},family_id=${familyId},mode=${mode}`])
    await conn.commit()
    return true
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    await conn.query('SET @internal_proc = NULL').catch(() => {})
  }
}

export async function addFamilyMember(adderId: string, input: AddFamilyInput): Promise<AddFamilyResult> {
  const adder = await getAdder(adderId)
  const block = blocker(adder)
  if (block) return { ok: false, code: block }
  const a = adder!
  const familyId = fam(a.FamilyID)
  if ((await familyRows(familyId)).length >= FAMILY_MAX) return { ok: false, code: 'full' }

  const [existing] = await pool.execute<RowDataPacket[]>(
    `SELECT MemberID, FirstName, LastName, FamilyID, DATE_FORMAT(Expiration, '%Y-%m-%d') AS Expiration
       FROM members WHERE Email = ? LIMIT 1`, [input.email])
  const district = input.district || a.District || ''

  let targetId: string
  let mode: 'created' | 'moved'
  if (existing.length) {
    const r = existing[0]
    if (fam(r.FamilyID) === familyId) return { ok: false, code: 'already_in_family' }
    if (fam(r.FamilyID)) return { ok: false, code: 'other_family' }
    if (!namesMatch(input, r as { FirstName: string; LastName: string })) return { ok: false, code: 'contact_admin' }
    if (r.Expiration && a.Expiration && r.Expiration > a.Expiration) return { ok: false, code: 'contact_admin' }
    targetId = String(r.MemberID); mode = 'moved'
  } else {
    // ⚠️ generate_member_id implicitly COMMITs (CLAUDE.md), so creation can't
    // share the attach transaction; a lost cap race leaves a pending record.
    const created = await createNewMember({
      email: input.email, firstName: input.firstName, lastName: input.lastName, membershipType: 'family',
    })
    targetId = created.memberId; mode = 'created'
  }

  const conn = await pool.getConnection()
  try {
    if (!(await attach(conn, a, targetId, district, mode))) return { ok: false, code: 'full' }
  } finally {
    conn.release()
  }
  return { ok: true, memberId: targetId, mode }
}
