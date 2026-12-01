import { renewEarlyPreview } from '@/app/(member)/portal/_components/RenewEarlyCard'

describe('renewEarlyPreview', () => {
  const today = '2026-11-30'

  it('active member renewing early keeps every day: current + 1 year', () => {
    expect(renewEarlyPreview({ status: 'active', expiresAt: '2027-03-31' }, today)).toBe('2028-03-31')
  })

  it('renewing on the expiration day itself still adds a year to that date', () => {
    expect(renewEarlyPreview({ status: 'active', expiresAt: '2026-11-30' }, today)).toBe('2027-11-30')
  })

  it('accepts a full ISO timestamp from the API', () => {
    expect(renewEarlyPreview({ status: 'active', expiresAt: '2027-03-31T00:00:00.000Z' }, today)).toBe('2028-03-31')
  })

  it('active member with no expiration on file gets today + 1 year', () => {
    expect(renewEarlyPreview({ status: 'active', expiresAt: undefined }, today)).toBe('2027-11-30')
  })

  it('hides for lifetime-dated memberships', () => {
    expect(renewEarlyPreview({ status: 'active', expiresAt: '2126-03-31' }, today)).toBeNull()
  })

  it.each(['inactive', 'pending', 'expired'] as const)('hides for %s members (they already get a Pay/Renew banner)', status => {
    expect(renewEarlyPreview({ status, expiresAt: '2026-03-31' }, today)).toBeNull()
  })
})
