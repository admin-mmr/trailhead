/**
 * family-plan.ts — which membership plans a member may pay for.
 *
 * Client-safe (no DB imports): used by the /join plan step and re-checked on
 * the server in /api/payments/submit.
 *
 * Rule: if anyone ELSE shares the member's FamilyID, only the Family plan is
 * allowed. The renewal trigger (trg_payments_sync_membership_only) extends
 * every member of the payer's FamilyID whatever plan was paid, so an
 * Individual ($30) payment by one family member renewed the whole household
 * at the individual price (A0001/B078, 12-02). Keyed on the FamilyID actually
 * shared, not the `Type` column — production has 16 active 'Family' members
 * with no FamilyID and 5 'Individual' members with one, and a lone member
 * renewing as Individual only extends themselves.
 */

export type MembershipPlan = 'individual' | 'family' | 'family_upgrade'

export const ALL_PLANS: readonly MembershipPlan[] = ['individual', 'family', 'family_upgrade']

/** A family = 2+ members sharing one FamilyID (the payer included). */
export function isSharedFamily(familyMemberCount: number | null | undefined): boolean {
  return (familyMemberCount ?? 0) >= 2
}

export function allowedPlans(familyMemberCount: number | null | undefined): readonly MembershipPlan[] {
  return isSharedFamily(familyMemberCount) ? ['family'] : ALL_PLANS
}

export const FAMILY_ONLY_ERROR = {
  en: 'Your membership is shared with your family, so it renews together on the Family plan ($50), which covers everyone.',
  zh: '您的会籍与家人共享，需选择家庭会员（$50）一起续费，全家都会一并续期。',
}
