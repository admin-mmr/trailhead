import { allowedPlans, isSharedFamily, ALL_PLANS } from '@/lib/membership/family-plan'

describe('family-plan rule', () => {
  it('2+ members sharing a FamilyID → Family plan only', () => {
    expect(allowedPlans(2)).toEqual(['family'])
    expect(allowedPlans(4)).toEqual(['family'])
    expect(isSharedFamily(2)).toBe(true)
  })
  it('no family, unknown, or a lone FamilyID → every plan', () => {
    for (const n of [0, 1, null, undefined]) expect(allowedPlans(n)).toEqual(ALL_PLANS)
  })
})
