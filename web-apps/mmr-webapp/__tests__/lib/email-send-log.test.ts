/**
 * @jest-environment node
 *
 * Every webapp email is logged to notification_log (12-02), so "what did this
 * member receive?" is answerable from /admin/emails. sendTracked keeps writing
 * its own deduped row, so sendEmail must not log it a second time.
 */
jest.mock('@/lib/db/notifications', () => ({
  logNotification: jest.fn(),
  claimNotification: jest.fn(),
  markSent: jest.fn(),
  markFailed: jest.fn(),
}))
jest.mock('@/lib/db/config', () => ({ getConfigValue: jest.fn().mockResolvedValue('') }))

import { sendEmail } from '@/lib/email/client'
import { sendTracked } from '@/lib/notifications/send-tracked'
import { logNotification } from '@/lib/db/notifications'
import { utcToNewYork } from '@/lib/email-log-format'

const mockLog = logNotification as jest.Mock
const fetchMock = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  process.env.GAS_WEBHOOK_URL = 'https://script.google.com/macros/s/X/exec'
  delete process.env.EMAIL_TRANSPORT
  fetchMock.mockResolvedValue({ ok: true, text: async () => '' })
  global.fetch = fetchMock as unknown as typeof fetch
})

const msg = {
  to: 'wendy@example.com', subject: "You're renewed! 续费成功", html: '<p>secret-body</p>',
  emailType: 'renewal_confirmation', memberId: 'A0001',
}

describe('sendEmail logs every send', () => {
  it('logs a sent row with type, member, recipient and subject — never the body', async () => {
    await sendEmail(msg)
    expect(mockLog).toHaveBeenCalledTimes(1)
    const row = mockLog.mock.calls[0][0]
    expect(row).toEqual({
      memberId: 'A0001', emailType: 'renewal_confirmation', recipient: 'wendy@example.com',
      subject: "You're renewed! 续费成功", status: 'sent',
      provider: 'gas', providerMessageId: null,
    })
    expect(JSON.stringify(row)).not.toContain('secret-body')
  })

  it('logs a failed row with the error, then still throws to the caller', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, statusText: 'ERR', text: async () => 'boom' })
    await expect(sendEmail(msg)).rejects.toThrow('GAS webhook failed')
    expect(mockLog.mock.calls[0][0]).toMatchObject({ status: 'failed', recipient: 'wendy@example.com' })
    expect(mockLog.mock.calls[0][0].error).toContain('GAS webhook failed')
  })

  it("a missing transport is logged as failed (the 12-01 case that went unseen)", async () => {
    delete process.env.GAS_WEBHOOK_URL
    await expect(sendEmail(msg)).rejects.toThrow('GAS_WEBHOOK_URL not set')
    expect(mockLog.mock.calls[0][0]).toMatchObject({ status: 'failed' })
  })

  it("untyped sends are logged as 'other' with no member", async () => {
    await sendEmail({ to: 'x@example.com', subject: 's', html: 'h' })
    expect(mockLog.mock.calls[0][0]).toMatchObject({ emailType: 'other', memberId: null })
  })

  it('skipLog suppresses the row (sendTracked writes its own)', async () => {
    await sendEmail({ ...msg, skipLog: true })
    expect(mockLog).not.toHaveBeenCalled()
  })

  it('sendTracked produces exactly ONE log row, not two', async () => {
    await sendTracked({ to: 'wendy@example.com', subject: 's', html: 'h', emailType: 'family_renewal', memberId: 'A0001' })
    expect(mockLog).toHaveBeenCalledTimes(1)
  })
})

describe('utcToNewYork', () => {
  it('converts the stored UTC time to club time', () => {
    expect(utcToNewYork('2026-12-02 02:08:42')).toBe('Dec 1, 2026, 9:08 PM')
  })
  it('passes through anything unparseable', () => {
    expect(utcToNewYork('n/a')).toBe('n/a')
  })
})
