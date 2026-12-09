// ============================================================
// lib/family-shared.ts — "Add a family member" (portal). Client-safe:
// limits, district choices, form validation. No DB.
// ============================================================

import { isDistrict } from '@/lib/districts'

/** The $50 family plan covers up to 4 people at one address (join page copy). */
export const FAMILY_MAX = 4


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
  if (value.district && !isDistrict(value.district)) errors.district = 'invalid'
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
