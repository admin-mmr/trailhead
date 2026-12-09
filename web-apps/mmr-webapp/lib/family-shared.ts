// ============================================================
// lib/family-shared.ts — "Add a family member" (portal). Client-safe:
// limits, district choices, form validation. No DB.
// ============================================================

/** The $50 family plan covers up to 4 people at one address (join page copy). */
export const FAMILY_MAX = 4

/** Exactly the values members.District already holds, so new rows group with the rest. */
export const FAMILY_DISTRICTS: { value: string; en: string; zh: string }[] = [
  { value: 'Manhattan',             en: 'Manhattan',     zh: '曼哈顿' },
  { value: 'Queens',                en: 'Queens',        zh: '皇后区' },
  { value: 'Brooklyn',              en: 'Brooklyn',      zh: '布鲁克林' },
  { value: 'Long Island',           en: 'Long Island',   zh: '长岛' },
  { value: 'Great Neck',            en: 'Great Neck',    zh: '大颈' },
  { value: 'New Jersey (excl. JC)', en: 'New Jersey',    zh: '新泽西' },
  { value: 'Jersey City',           en: 'Jersey City',   zh: '泽西城' },
  { value: 'Westchester',           en: 'Westchester',   zh: '威郡' },
  { value: 'Connecticut',           en: 'Connecticut',   zh: '康州' },
  { value: 'Other',                 en: 'Other',         zh: '其他' },
]

export interface AddFamilyInput { firstName: string; lastName: string; email: string; district: string }

export type AddFamilyField = keyof AddFamilyInput

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Trimmed input + per-field errors (bilingual keys resolved by the caller). */
export function validateAddFamily(raw: Partial<Record<AddFamilyField, unknown>>): {
  value: AddFamilyInput; errors: Partial<Record<AddFamilyField, 'required' | 'invalid'>>
} {
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
  const value: AddFamilyInput = {
    firstName: s(raw.firstName, 60),
    lastName:  s(raw.lastName, 60),
    email:     s(raw.email, 120).toLowerCase(),
    district:  s(raw.district, 40),
  }
  const errors: Partial<Record<AddFamilyField, 'required' | 'invalid'>> = {}
  if (!value.firstName) errors.firstName = 'required'
  if (!value.lastName)  errors.lastName = 'required'
  if (!value.email) errors.email = 'required'
  else if (!EMAIL_RE.test(value.email)) errors.email = 'invalid'
  if (value.district && !FAMILY_DISTRICTS.some(d => d.value === value.district)) errors.district = 'invalid'
  return { value, errors }
}

/** One person in the family, as the portal shows it. */
export interface FamilyPerson { memberId: string; firstName: string; lastName: string; district: string | null; isMe: boolean }

export interface MyFamily {
  /** can this member add people right now */
  canAdd:     boolean
  /** why not, when canAdd is false */
  reason:     'not_family' | 'not_active' | 'full' | null
  familyId:   string | null
  expiration: string | null
  members:    FamilyPerson[]
}
