/**
 * @jest-environment node
 *
 * Email moves from Apps Script to Azure Communication Services behind the
 * EMAIL_TRANSPORT switch. These pin: which provider runs, what ACS is sent,
 * that a slow-but-accepted send is NOT reported as a failure (that would make
 * sendTracked release its claim and mail the member twice), and that a hard
 * rejection IS reported.
 */
const beginSend = jest.fn()
const EmailClient = jest.fn(() => ({ beginSend }))
jest.mock('@azure/communication-email', () => ({ EmailClient }))
jest.mock('@/lib/db/notifications', () => ({ logNotification: jest.fn() }))
jest.mock('@/lib/db/config', () => ({ getConfigValue: jest.fn().mockResolvedValue('') }))

import { getTransport } from '@/lib/email/transport'
import { acsTransport, resetAcsClientForTests, ACS_POLL_TIMEOUT_MS } from '@/lib/email/transport/acs'
import { sendEmail } from '@/lib/email/client'
import { logNotification } from '@/lib/db/notifications'

const mockLog = logNotification as jest.Mock

function poller(result: unknown) {
  return {
    pollUntilDone: jest.fn().mockResolvedValue(result),
    stopPolling:   jest.fn(),
    toString:      () => '{}',
  }
}

const msg = { to: 'wei@example.com', subject: 'Hi', html: '<p>Hello <b>Wei</b></p>' }

beforeEach(() => {
  jest.clearAllMocks()
  resetAcsClientForTests()
  process.env.ACS_CONNECTION_STRING = 'endpoint=https://mmr.communication.azure.com/;accesskey=abc'
  process.env.EMAIL_FROM = 'notifications@mmrunners.org'
  delete process.env.EMAIL_REPLY_TO
  delete process.env.EMAIL_TRANSPORT
})

describe('getTransport', () => {
  it('defaults to gas, so deploying this changes nothing until the setting flips', () => {
    expect(getTransport().provider).toBe('gas')
  })

  it('selects acs (case/space-insensitive)', () => {
    process.env.EMAIL_TRANSPORT = ' ACS '
    expect(getTransport().provider).toBe('acs')
  })

  it('refuses an unknown value rather than guessing', () => {
    process.env.EMAIL_TRANSPORT = 'smtp'
    expect(() => getTransport()).toThrow("EMAIL_TRANSPORT='smtp'")
  })
})

describe('acsTransport.send', () => {
  it('sends from the club domain with reply-to admin, cc, a text part, and no tracking', async () => {
    beginSend.mockResolvedValue(poller({ id: 'op-1', status: 'Succeeded' }))

    const result = await acsTransport.send({ ...msg, cc: ['admin@mmrunners.org'] })

    expect(result).toEqual({ provider: 'acs', messageId: 'op-1' })
    expect(EmailClient).toHaveBeenCalledWith(process.env.ACS_CONNECTION_STRING)
    const [message] = beginSend.mock.calls[0]
    expect(message).toEqual({
      senderAddress: 'notifications@mmrunners.org',
      content: { subject: 'Hi', html: msg.html, plainText: 'Hello Wei' },
      recipients: { to: [{ address: 'wei@example.com' }], cc: [{ address: 'admin@mmrunners.org' }] },
      replyTo: [{ address: 'admin@mmrunners.org' }],
      disableUserEngagementTracking: true,
    })
  })

  it('omits cc when there is none and honours EMAIL_REPLY_TO', async () => {
    process.env.EMAIL_REPLY_TO = 'treasurer@mmrunners.org'
    beginSend.mockResolvedValue(poller({ id: 'op-2', status: 'Succeeded' }))
    await acsTransport.send({ ...msg, text: 'custom text' })
    const [message] = beginSend.mock.calls[0]
    expect(message.recipients).toEqual({ to: [{ address: 'wei@example.com' }] })
    expect(message.replyTo).toEqual([{ address: 'treasurer@mmrunners.org' }])
    expect(message.content.plainText).toBe('custom text')
  })

  it('reuses one client across sends', async () => {
    beginSend.mockResolvedValue(poller({ id: 'op', status: 'Succeeded' }))
    await acsTransport.send(msg)
    await acsTransport.send(msg)
    expect(EmailClient).toHaveBeenCalledTimes(1)
  })

  it.each(['ACS_CONNECTION_STRING', 'EMAIL_FROM'])('fails loudly when %s is missing', async (name) => {
    delete process.env[name]
    await expect(acsTransport.send(msg)).rejects.toThrow(`${name} not set`)
    expect(beginSend).not.toHaveBeenCalled()
  })

  it('reports a rejected message as a failure, with the reason', async () => {
    beginSend.mockResolvedValue(poller({
      id: 'op-3', status: 'Failed', error: { message: 'Recipient address is suppressed' },
    }))
    await expect(acsTransport.send(msg)).rejects.toThrow('Recipient address is suppressed')
  })

  it('passes through an error from the initial request (nothing was accepted)', async () => {
    beginSend.mockRejectedValue(new Error('401 Unauthorized'))
    await expect(acsTransport.send(msg)).rejects.toThrow('401 Unauthorized')
  })

  it('treats accepted-but-slow as sent, so sendTracked never double-mails', async () => {
    jest.useFakeTimers()
    try {
      const slow = {
        pollUntilDone: jest.fn(({ abortSignal }: { abortSignal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            abortSignal.addEventListener('abort', () => reject(new Error('The operation was aborted.')))
          })),
        stopPolling: jest.fn(),
        toString: () => JSON.stringify({ state: { config: {
          operationLocation: 'https://mmr.communication.azure.com/emails/operations/abc-123?api-version=2023-03-31',
        } } }),
      }
      beginSend.mockResolvedValue(slow)

      const pending = acsTransport.send(msg)
      await jest.advanceTimersByTimeAsync(ACS_POLL_TIMEOUT_MS)

      await expect(pending).resolves.toEqual({ provider: 'acs', messageId: 'abc-123' })
      expect(slow.stopPolling).toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('sendEmail with EMAIL_TRANSPORT=acs', () => {
  it('logs the provider and message id', async () => {
    process.env.EMAIL_TRANSPORT = 'acs'
    beginSend.mockResolvedValue(poller({ id: 'op-9', status: 'Succeeded' }))

    const result = await sendEmail({ ...msg, cc: 'a@x.org, b@x.org', emailType: 'welcome' })

    expect(result).toEqual({ provider: 'acs', messageId: 'op-9' })
    expect(beginSend.mock.calls[0][0].recipients.cc).toEqual([{ address: 'a@x.org' }, { address: 'b@x.org' }])
    expect(mockLog).toHaveBeenCalledWith(expect.objectContaining({
      status: 'sent', provider: 'acs', providerMessageId: 'op-9',
    }))
  })

  it('logs a misconfigured ACS as a failed row and throws', async () => {
    process.env.EMAIL_TRANSPORT = 'acs'
    delete process.env.ACS_CONNECTION_STRING
    await expect(sendEmail(msg)).rejects.toThrow('ACS_CONNECTION_STRING not set')
    expect(mockLog).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', provider: 'acs' }))
  })
})
