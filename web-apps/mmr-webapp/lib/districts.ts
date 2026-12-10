/**
 * The club's districts — the ONLY values a member can pick for members.District.
 *
 * Client-safe (no DB imports): used by the join form + profile dropdowns and by
 * the API schemas that validate what they submit. Free text was the source of
 * one-off spellings ('NYC', 'NJ', 'Nassau', 'Suffolk County', …) that each
 * became their own district in counts; those rows were merged into these names
 * on 12-08 (revert: db/archive/REVERT_district_cleanup_20261208.sql), and
 * 'New Jersey' was merged into 'New Jersey (excl. JC)' the same day
 * (revert: db/archive/REVERT_district_merge_nj_20261208.sql).
 *
 * `value` is what is stored in the DB — never change one without migrating the
 * rows that hold it. Ordered by member count, largest first.
 */
import { z } from 'zod'

export const DISTRICTS = [
  { value: 'Manhattan',             zh: '曼哈顿' },
  { value: 'Long Island',           zh: '长岛' },
  { value: 'Queens',                zh: '皇后区' },
  { value: 'Great Neck',            zh: '大颈' },
  { value: 'New Jersey (excl. JC)', zh: '新泽西（不含泽西市）' },
  { value: 'Brooklyn',              zh: '布鲁克林' },
  { value: 'Westchester',           zh: '威彻斯特' },
  { value: 'Connecticut',           zh: '康涅狄格' },
  { value: 'Jersey City',           zh: '泽西市' },
  { value: 'Other',                 zh: '其他' },
] as const

export type District = (typeof DISTRICTS)[number]['value']

export const DISTRICT_VALUES = DISTRICTS.map(d => d.value) as [District, ...District[]]

export function isDistrict(v: unknown): v is District {
  return typeof v === 'string' && (DISTRICT_VALUES as readonly string[]).includes(v)
}

/** Optional district: one of DISTRICTS, or '' / absent for "not given". */
export const districtSchema = z
  .union([z.literal(''), z.enum(DISTRICT_VALUES)], {
    errorMap: () => ({ message: 'Please choose a district from the list' }),
  })
  .optional()
