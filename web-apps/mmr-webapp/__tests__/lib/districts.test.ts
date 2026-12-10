import { DISTRICTS, DISTRICT_VALUES, districtSchema, isDistrict } from '@/lib/districts'

describe('district list', () => {
  it('accepts every listed district, blank and absent', () => {
    for (const v of DISTRICT_VALUES) expect(districtSchema.safeParse(v).success).toBe(true)
    expect(districtSchema.safeParse('').success).toBe(true)
    expect(districtSchema.safeParse(undefined).success).toBe(true)
  })

  it.each([
    'NYC', 'NJ', 'Nassau', 'Bronx', 'Suffolk County', 'Great Neck Long Island',
    'Mineola, Nassau County, Long Island', 'New Jersey', 'manhattan', ' Manhattan', 'New Jersey (excl.JC)',
  ])('rejects the merged / free-text value %p', v => {
    const r = districtSchema.safeParse(v)
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].message).toBe('Please choose a district from the list')
  })

  it('has unique values and a Chinese label for each', () => {
    expect(new Set(DISTRICT_VALUES).size).toBe(DISTRICTS.length)
    for (const d of DISTRICTS) expect(d.zh.length).toBeGreaterThan(0)
  })

  it('isDistrict narrows only exact listed values', () => {
    expect(isDistrict('Great Neck')).toBe(true)
    expect(isDistrict('Great Neck Long Island')).toBe(false)
    expect(isDistrict(null)).toBe(false)
  })
})
