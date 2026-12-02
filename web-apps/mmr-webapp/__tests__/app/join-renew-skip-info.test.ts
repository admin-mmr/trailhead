/**
 * Renewing members whose record already passes the Info form's validation go
 * straight from Plan to Payment; incomplete records still land on the form.
 */
import { renderHook, act, waitFor } from '@testing-library/react'
import { useJoinFlow } from '@/app/(public)/join/_components/useJoinFlow'
import { validateInfo, type MemberInfo } from '@/app/(public)/join/_components/shared'

jest.mock('@/lib/i18n/context', () => ({ useLang: () => ({ lang: 'en' }) }))

const COMPLETE = {
  memberId: 'A0123', firstName: 'Jane', lastName: 'Runner', email: 'jane@example.com',
  phone: '212-555-0100', gender: 'Female', yearBorn: 1985, status: 'active',
}

function mockMe(member: object | null) {
  global.fetch = jest.fn((url: string) => {
    if (url === '/api/members/me') {
      return Promise.resolve(member
        ? { ok: true, json: () => Promise.resolve({ ok: true, data: member }) }
        : { ok: false, json: () => Promise.resolve({ ok: false }) })
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ testMode: false }) })
  }) as unknown as typeof fetch
}

beforeAll(() => { window.scrollTo = jest.fn() })

describe('validateInfo', () => {
  const base: MemberInfo = {
    firstName: 'Jane', lastName: 'Runner', email: 'jane@example.com', phone: '',
    wechatId: '', district: '', gender: 'Female', yearBorn: '', nyrrRunnerName: '',
  }
  it('accepts a complete record (optional fields blank)', () => {
    expect(validateInfo(base)).toEqual({})
  })
  it('flags a blank gender — 45 active members have one', () => {
    expect(Object.keys(validateInfo({ ...base, gender: '' }))).toEqual(['gender'])
  })
})

describe('useJoinFlow — renewing member', () => {
  it('skips Info: plan → payment, Back returns to plan', async () => {
    mockMe(COMPLETE)
    const { result } = renderHook(() => useJoinFlow())
    await waitFor(() => expect(result.current.isRenewing).toBe(true))
    await waitFor(() => expect(result.current.memberId).toBe('A0123'))

    act(() => result.current.nextStep())
    expect(result.current.step).toBe('payment')
    expect(result.current.skippedInfo).toBe(true)

    act(() => result.current.prevStep())
    expect(result.current.step).toBe('plan')
  })

  it('"Edit details" opens the pre-filled form', async () => {
    mockMe(COMPLETE)
    const { result } = renderHook(() => useJoinFlow())
    await waitFor(() => expect(result.current.memberId).toBe('A0123'))
    act(() => result.current.nextStep())
    act(() => result.current.editInfo())
    expect(result.current.step).toBe('info')
    expect(result.current.skippedInfo).toBe(false)
    expect(result.current.info.firstName).toBe('Jane')
  })

  it('incomplete record lands on Info with only the missing field flagged', async () => {
    mockMe({ ...COMPLETE, gender: '' })
    const { result } = renderHook(() => useJoinFlow())
    await waitFor(() => expect(result.current.memberId).toBe('A0123'))
    act(() => result.current.nextStep())
    expect(result.current.step).toBe('info')
    expect(Object.keys(result.current.fieldErrors)).toEqual(['gender'])
  })

  it('new (logged-out) visitor still gets the Info form', async () => {
    mockMe(null)
    const { result } = renderHook(() => useJoinFlow())
    await waitFor(() => expect(global.fetch).toHaveBeenCalled())
    act(() => result.current.nextStep())
    expect(result.current.step).toBe('info')
    expect(result.current.fieldErrors).toEqual({})
  })
})

describe('sign-in prompt for signed-out visitors', () => {
  it('memberChecked turns true for a signed-out visitor, isRenewing stays false', async () => {
    mockMe(null)
    const { result } = renderHook(() => useJoinFlow())
    expect(result.current.memberChecked).toBe(false)
    await waitFor(() => expect(result.current.memberChecked).toBe(true))
    expect(result.current.isRenewing).toBe(false)
  })

  it('memberChecked also turns true for a signed-in member (prompt hidden via isRenewing)', async () => {
    mockMe(COMPLETE)
    const { result } = renderHook(() => useJoinFlow())
    await waitFor(() => expect(result.current.memberChecked).toBe(true))
    expect(result.current.isRenewing).toBe(true)
  })

  it('links to /login and comes back to /join', () => {
    const { SIGN_IN_TO_RENEW_HREF } = jest.requireActual('@/app/(public)/join/_components/SignInToRenew')
    expect(SIGN_IN_TO_RENEW_HREF).toBe('/login?from=%2Fjoin')
  })
})

describe('payment methods on /join', () => {
  it('offers card only (Zelle/Venmo hidden 12-01) and defaults to it', async () => {
    const { PAY_METHODS } = jest.requireActual('@/app/(public)/join/_components/shared')
    expect(PAY_METHODS).toEqual(['card'])
    mockMe(null)
    const { result } = renderHook(() => useJoinFlow())
    expect(result.current.payMethod).toBe('card')
  })
})

describe('family members on /join', () => {
  it('a member sharing a FamilyID gets the Family plan only, pre-selected', async () => {
    mockMe({ ...COMPLETE, familyId: 'B078', familyMemberCount: 2 })
    const { result } = renderHook(() => useJoinFlow())
    await waitFor(() => expect(result.current.isRenewing).toBe(true))
    expect(result.current.plan).toBe('family')
    expect(result.current.allowedPlans).toEqual(['family'])
    expect(result.current.familyMemberCount).toBe(2)
  })

  it('an individual member keeps every plan and the Individual default', async () => {
    mockMe({ ...COMPLETE, familyMemberCount: 0 })
    const { result } = renderHook(() => useJoinFlow())
    await waitFor(() => expect(result.current.isRenewing).toBe(true))
    expect(result.current.plan).toBe('individual')
    expect(result.current.allowedPlans).toEqual(['individual', 'family', 'family_upgrade'])
  })
})
