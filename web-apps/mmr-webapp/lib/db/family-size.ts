import { getDb } from './connection'

/**
 * How many members share this FamilyID (any status, the member included).
 * 0 for no FamilyID. Drives the family-only renewal rule (lib/membership/family-plan.ts).
 */
export async function countFamilyMembers(familyId: string | null | undefined): Promise<number> {
  const id = familyId?.trim()
  if (!id) return 0
  const db = getDb()
  const [rows] = await db.execute<any[]>(
    `SELECT COUNT(*) AS n FROM members WHERE FamilyID = ?`,
    [id]
  )
  return Number(rows[0]?.n ?? 0)
}
