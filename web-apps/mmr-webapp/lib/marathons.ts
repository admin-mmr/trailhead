// ─────────────────────────────────────────────────────────────────────────────
// Boston-qualifier reference data for /portal/marathons.
//
// Hand-curated, NOT fetched: every fact below was read on the source page on
// CHECKED_ON (B.A.A. qualify page, each race's own site). There is no official
// "list of Boston qualifiers" — the B.A.A. accepts any USATF/AIMS-certified
// full marathon — so a race's status here reflects what we could verify, not a
// B.A.A. ruling. Re-check every fall when the B.A.A. publishes the next year's
// standards and races post their dates; update CHECKED_ON when you do.
//
// Client-safe: no server imports (see the lib/db/* landmine in CLAUDE.md).
// ─────────────────────────────────────────────────────────────────────────────

export const CHECKED_ON = '2026-11-29'

export const BAA_QUALIFY_URL = 'https://www.baa.org/races/boston-marathon/qualify'
export const USATF_COURSE_SEARCH_URL = 'https://certifiedroadraces.com/search/'
export const FINDMYMARATHON_BQ_URL = 'https://findmymarathon.com/calendar-boston-qualifiers.php'

/** Applies to the 2027 and 2028 Boston Marathons (identical tables on baa.org). */
export const BQ_STANDARDS: ReadonlyArray<{ age: string; men: string; womenNb: string }> = [
  { age: '18–34', men: '2:55:00', womenNb: '3:25:00' },
  { age: '35–39', men: '3:00:00', womenNb: '3:30:00' },
  { age: '40–44', men: '3:05:00', womenNb: '3:35:00' },
  { age: '45–49', men: '3:15:00', womenNb: '3:45:00' },
  { age: '50–54', men: '3:20:00', womenNb: '3:50:00' },
  { age: '55–59', men: '3:30:00', womenNb: '4:00:00' },
  { age: '60–64', men: '3:50:00', womenNb: '4:20:00' },
  { age: '65–69', men: '4:05:00', womenNb: '4:35:00' },
  { age: '70–74', men: '4:20:00', womenNb: '4:50:00' },
  { age: '75–79', men: '4:35:00', womenNb: '5:05:00' },
  { age: '80+',   men: '4:50:00', womenNb: '5:20:00' },
]

/**
 * - `bq`        the race's own site says USATF-certified AND Boston qualifier
 * - `certified` the race publishes a USATF certification number; that alone
 *               meets the B.A.A. course rule, though the site doesn't say "BQ"
 * - `check`     we could not confirm certification — look it up before relying on it
 */
export type BqStatus = 'bq' | 'certified' | 'check'

export interface Marathon {
  name: string
  /** ISO date when the 2027 date is published; otherwise null + `whenEn/Zh`. */
  date: string | null
  whenEn: string
  whenZh: string
  place: string
  url: string
  status: BqStatus
  noteEn?: string
  noteZh?: string
}

/** Tri-state + nearby full marathons, Dec 2026 – Nov 2027, in date order. */
export const MARATHONS: ReadonlyArray<Marathon> = [
  {
    name: 'Jersey City Marathon', date: '2027-04-18',
    whenEn: 'Sun, Apr 18, 2027', whenZh: '2027年4月18日（周日）',
    place: 'Jersey City, NJ', url: 'https://jerseycitymarathon.com/', status: 'bq',
  },
  {
    name: 'Long Island Marathon', date: '2027-05-02',
    whenEn: 'Sun, May 2, 2027', whenZh: '2027年5月2日（周日）',
    place: 'East Meadow, NY (Eisenhower Park)', url: 'https://www.runlongislandmarathon.com/',
    status: 'bq',
    noteEn: 'Race FAQ: USATF-certified course and a Boston qualifier.',
    noteZh: '赛事 FAQ 确认：USATF 认证赛道，可作为波士顿资格赛。',
  },
  {
    name: 'Buffalo Marathon', date: null,
    whenEn: 'Memorial Day weekend 2027 (date TBA)', whenZh: '2027年阵亡将士纪念日周末（日期待定）',
    place: 'Buffalo, NY', url: 'https://thebuffalomarathon.com/', status: 'check',
  },
  {
    name: 'Wineglass Marathon', date: '2027-10-03',
    whenEn: 'Sun, Oct 3, 2027', whenZh: '2027年10月3日（周日）',
    place: 'Corning, NY', url: 'https://wineglassmarathon.com/', status: 'bq',
    noteEn: 'Net downhill, but under the 1,500 ft limit — no time adjustment.',
    noteZh: '整体下坡，但落差低于 1,500 英尺，不加时。',
  },
  {
    name: 'Steamtown Marathon', date: '2027-10-10',
    whenEn: 'Sun, Oct 10, 2027', whenZh: '2027年10月10日（周日）',
    place: 'Scranton, PA', url: 'https://steamtownmarathon.com/', status: 'bq',
    noteEn: '30th running. Registration opens April 1.',
    noteZh: '第30届。4月1日开放报名。',
  },
  {
    name: 'Eversource Hartford Marathon', date: null,
    whenEn: 'October 2027 (date TBA; 2026 was Oct 10)', whenZh: '2027年10月（日期待定；2026年为10月10日）',
    place: 'Hartford, CT', url: 'https://www.hartfordmarathon.com/eversource-hartford-marathon/',
    status: 'check',
    noteEn: '2027 registration opens Jan 1, 2027.',
    noteZh: '2027年报名于2027年1月1日开放。',
  },
  {
    name: 'Atlantic City Marathon', date: '2027-10-16',
    whenEn: 'Oct 16–17, 2027 weekend', whenZh: '2027年10月16–17日周末',
    place: 'Atlantic City, NJ', url: 'https://acraceseries.com/', status: 'certified',
    noteEn: 'USATF certification NJ22009DB.',
    noteZh: 'USATF 认证编号 NJ22009DB。',
  },
  {
    name: 'Philadelphia Marathon', date: '2027-11-19',
    whenEn: 'Nov 19–21, 2027 weekend', whenZh: '2027年11月19–21日周末',
    place: 'Philadelphia, PA', url: 'https://www.philadelphiamarathon.com/', status: 'bq',
  },
]
