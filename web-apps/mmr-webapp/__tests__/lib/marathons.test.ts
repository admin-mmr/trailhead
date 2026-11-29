import { BQ_STANDARDS, CHECKED_ON, MARATHONS } from '@/lib/marathons'
import { isSafeHttpUrl } from '@/lib/safe-url'

describe('lib/marathons reference data', () => {
  it('lists races in date order (undated races sit where their window falls)', () => {
    const dated = MARATHONS.filter(m => m.date).map(m => m.date as string)
    expect([...dated].sort()).toEqual(dated)
  })

  it('uses only safe external links', () => {
    for (const m of MARATHONS) expect(isSafeHttpUrl(m.url)).toBe(true)
  })

  it('gives every race both languages and a dated or TBA label', () => {
    for (const m of MARATHONS) {
      expect(m.whenEn).toBeTruthy()
      expect(m.whenZh).toBeTruthy()
      expect(Boolean(m.noteEn)).toBe(Boolean(m.noteZh))
      if (!m.date) expect(m.whenEn).toMatch(/TBA/)
    }
  })

  it('has 11 age groups with women/NB exactly 30 min slower than men', () => {
    const secs = (t: string) => t.split(':').map(Number).reduce((a, n) => a * 60 + n, 0)
    expect(BQ_STANDARDS).toHaveLength(11)
    for (const r of BQ_STANDARDS) expect(secs(r.womenNb) - secs(r.men)).toBe(30 * 60)
  })

  it('records when the facts were checked', () => {
    expect(CHECKED_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
