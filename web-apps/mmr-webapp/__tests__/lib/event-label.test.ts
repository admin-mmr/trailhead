// Navbar pill label for an event open for registration.
import { shortEventLabel } from '@/lib/event-label'

describe('shortEventLabel', () => {
  const gala = { titleEn: 'Misty Mountain Runners 2027 Annual Gala', eventDate: '2027-02-13' }
  it('a gala → "Gala 2027" / "2027 年会报名" (year from the event date)', () => {
    expect(shortEventLabel(gala, false)).toBe('Gala 2027')
    expect(shortEventLabel(gala, true)).toBe('2027 年会报名')
  })
  it('any other event → a generic "Register"', () => {
    expect(shortEventLabel({ titleEn: 'Summer Picnic', eventDate: '2027-07-04' }, false)).toBe('Register')
    expect(shortEventLabel({ titleEn: 'Summer Picnic', eventDate: '2027-07-04' }, true)).toBe('活动报名')
  })
})
