import { myEventStatus, statusBySlug } from '@/lib/my-event-status'
import type { MyEventRegistration } from '@/lib/db/my-history'

const reg = (p: Partial<MyEventRegistration>): MyEventRegistration => ({
  orderId: 'O', slug: 'gala-2027', titleEn: 'Gala', titleZh: null, eventDate: '2027-02-13', venueName: null,
  role: 'registrant', status: 'registered', people: 1, paid: 70, refunded: 0, registeredBy: null, pageVisible: true, ...p,
})

describe('myEventStatus', () => {
  it('none when nothing for that event', () => {
    expect(myEventStatus('gala-2027', [reg({ slug: 'other' })])).toBe('none')
  })
  it('a cancelled registration counts as none (they can register again)', () => {
    expect(myEventStatus('gala-2027', [reg({ status: 'cancelled' })])).toBe('none')
  })
  it('paid beats guest beats waitlist beats an unpaid draft', () => {
    expect(myEventStatus('gala-2027', [reg({ status: 'unpaid' }), reg({ status: 'registered', role: 'guest' })])).toBe('guest')
    expect(myEventStatus('gala-2027', [reg({ status: 'registered', role: 'guest' }), reg({ status: 'registered' })])).toBe('registered')
    expect(myEventStatus('gala-2027', [reg({ status: 'unpaid' }), reg({ status: 'waitlist' })])).toBe('waitlist')
    expect(myEventStatus('gala-2027', [reg({ status: 'unpaid' })])).toBe('unpaid')
  })
  it('statusBySlug maps every open event', () => {
    expect(statusBySlug(['gala-2027', 'picnic'], [reg({})])).toEqual({ 'gala-2027': 'registered', picnic: 'none' })
  })
})
