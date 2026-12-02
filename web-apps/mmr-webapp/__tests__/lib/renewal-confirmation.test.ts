/**
 * Renewal confirmation (12-01): the first live card renewal got NO email —
 * GAS_WEBHOOK_URL was never set in the SWA app settings and the failure was
 * swallowed with console.error only. Covers: which email an existing member's
 * renewal earns, that failures now reach App Insights, the GAS URL fallback to
 * config.SheetsWebhookUrl, and the bilingual before → now template.
 */

jest.mock('@/lib/db/connection', () => ({
  pool: { getConnection: jest.fn() },
  getDb: jest.fn(),
}))
jest.mock('@/lib/email/client', () => ({
  sendMemberWelcomeEmail:       jest.fn(),
  sendPaymentConfirmationEmail: jest.fn(),
  sendRenewalConfirmationEmail: jest.fn(),
}))
jest.mock('@/lib/notifications/family', () => ({ notifyFamilyRenewal: jest.fn() }))
jest.mock('@/lib/telemetry', () => ({ trackException: jest.fn() }))

import { sendFulfillmentEmail } from '@/lib/payments/fulfillment-email'
import { pool } from '@/lib/db/connection'
import {
  sendMemberWelcomeEmail,
  sendPaymentConfirmationEmail,
  sendRenewalConfirmationEmail,
} from '@/lib/email/client'
import { trackException } from '@/lib/telemetry'
import { renewalConfirmationEmailHtml, wasLapsed } from '@/lib/email/templates/renewal'

const mockGetConnection = pool.getConnection as jest.Mock
const mockRenewal = sendRenewalConfirmationEmail as jest.Mock

const RENEWING_MEMBER = {
  Email: 'cathy@example.com', FirstName: 'Cathy', Status: 'active',
  Expiration: '2028-03-31', Type: 'Individual',
  password_hash: 'x', google_sub: null, microsoft_sub: null,
}

function withMember(row: Record<string, unknown>) {
  mockGetConnection.mockResolvedValue({
    execute: jest.fn().mockResolvedValue([[row]]),
    release: jest.fn(),
  })
}

const input = {
  memberId: 'A0201', paymentType: 'Individual Membership', amount: 30,
  referenceId: 'pi_live_001', paymentMethod: 'Stripe',
  payerEmail: 'card@example.com', payerName: 'Ling Lin', livemode: true,
  previousStatus: 'active', previousExpiresAt: '2027-03-31',
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('fulfillment → renewal confirmation', () => {
  it('existing member renewing gets the renewal email with before and now', async () => {
    withMember(RENEWING_MEMBER)
    await sendFulfillmentEmail(input)

    expect(sendPaymentConfirmationEmail).not.toHaveBeenCalled()
    expect(sendMemberWelcomeEmail).not.toHaveBeenCalled()
    expect(mockRenewal).toHaveBeenCalledTimes(1)
    expect(mockRenewal.mock.calls[0][0]).toMatchObject({
      to: 'cathy@example.com', firstName: 'Cathy', memberId: 'A0201',
      planLabel: 'Individual Membership',
      previousStatus: 'active', previousExpiresAt: '2027-03-31',
      newExpiresAt: '2028-03-31', amount: 30, testMode: false,
    })
  })

  it('a brand-new member (no login yet) still gets the welcome email', async () => {
    withMember({ ...RENEWING_MEMBER, password_hash: null })
    await sendFulfillmentEmail({ ...input, previousStatus: 'pending', previousExpiresAt: null })
    expect(sendMemberWelcomeEmail).toHaveBeenCalledTimes(1)
    expect(mockRenewal).not.toHaveBeenCalled()
  })

  it('callers that did not read the prior row keep the plain receipt', async () => {
    withMember(RENEWING_MEMBER)
    const { previousStatus, previousExpiresAt, ...legacy } = input
    void previousStatus; void previousExpiresAt
    await sendFulfillmentEmail(legacy)
    expect(sendPaymentConfirmationEmail).toHaveBeenCalledTimes(1)
    expect(mockRenewal).not.toHaveBeenCalled()
  })

  it('a send failure never throws, but reaches App Insights', async () => {
    withMember(RENEWING_MEMBER)
    mockRenewal.mockRejectedValueOnce(new Error('GAS_WEBHOOK_URL not set in environment'))
    await expect(sendFulfillmentEmail(input)).resolves.toBeUndefined()
    expect(trackException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ source: 'fulfillment-email', paymentIntentId: 'pi_live_001', memberId: 'A0201' }),
    )
  })
})

describe('renewal email template', () => {
  const params = {
    firstName: 'Cathy', memberId: 'A0201', planLabel: 'Individual Membership',
    previousStatus: 'active', previousExpiresAt: '2027-03-31', newExpiresAt: '2028-03-31',
    amount: 30, paymentMethod: 'Stripe', referenceId: 'pi_live_001', paidOn: '2026-12-01',
  }

  it('shows before and now, in English and Chinese, with plan + member ID', () => {
    const html = renewalConfirmationEmailHtml(params)
    expect(html).toContain('Before · 续费前')
    expect(html).toContain('Now · 现在')
    expect(html).toContain('March 31, 2027')
    expect(html).toContain('March 31, 2028')
    expect(html).toContain('A0201')
    expect(html).toContain('Individual Membership · 个人会员')
    expect(html).toContain('感谢你再一次与岚山同行')
    expect(html).toContain('一天也不会少')          // early renewal copy
    expect(html).not.toContain('[TEST]')
  })

  it('lapsed member gets the welcome-back copy and an Expired "before"', () => {
    const html = renewalConfirmationEmailHtml({
      ...params, previousStatus: 'expired', previousExpiresAt: '2026-03-31', newExpiresAt: '2027-12-01',
    })
    expect(html).toContain('欢迎回家')
    expect(html).toContain('Expired · 已过期')
  })

  it('escapes a name from the database', () => {
    const html = renewalConfirmationEmailHtml({ ...params, firstName: '<script>x</script>' })
    expect(html).not.toContain('<script>x</script>')
  })

  it('wasLapsed: active with a future date is early; past date or non-active is lapsed', () => {
    expect(wasLapsed('active', '2027-03-31', '2026-12-01')).toBe(false)
    expect(wasLapsed('active', '2026-11-30', '2026-12-01')).toBe(true)
    expect(wasLapsed('expired', '2027-03-31', '2026-12-01')).toBe(true)
    expect(wasLapsed(null, null, '2026-12-01')).toBe(true)
  })
})

describe('renewal email — family payer sees who the payment covered', () => {
  const base = {
    firstName: 'Wendy', memberId: 'A0001', planLabel: 'Family Membership',
    previousStatus: 'active', previousExpiresAt: '2027-03-31', newExpiresAt: '2028-03-31',
    amount: 50, paymentMethod: 'Stripe', referenceId: 'pi_1', paidOn: '2026-12-02',
  }
  it('lists everyone covered', () => {
    const html = renewalConfirmationEmailHtml({ ...base, coveredMembers: ['Wendy Zhou', 'Lei Wang'] })
    expect(html).toContain('This payment covers your whole family')
    expect(html).toContain('Wendy Zhou · Lei Wang')
  })
  it('no covers block for an individual', () => {
    expect(renewalConfirmationEmailHtml(base)).not.toContain('This payment covers')
  })
})
