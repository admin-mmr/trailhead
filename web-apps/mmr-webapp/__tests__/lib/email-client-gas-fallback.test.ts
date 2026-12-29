/**
 * @jest-environment node
 *
 * SWA never had GAS_WEBHOOK_URL, so every webapp email threw (12-01). The client
 * now falls back to config.SheetsWebhookUrl — the row the Flask admin already uses.
 */
jest.mock('@/lib/db/config', () => ({ getConfigValue: jest.fn() }))

import { sendEmail } from '@/lib/email/client'
import { getConfigValue } from '@/lib/db/config'

const mockConfig = getConfigValue as jest.Mock
const fetchMock = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  delete process.env.GAS_WEBHOOK_URL
  fetchMock.mockResolvedValue({ ok: true, text: async () => '' })
  global.fetch = fetchMock as unknown as typeof fetch
})

const msg = { to: 'a@example.com', subject: 's', html: '<p>h</p>' }

it('uses config.SheetsWebhookUrl when the env var is missing', async () => {
  mockConfig.mockResolvedValue('https://script.google.com/macros/s/CONFIG/exec')
  await sendEmail(msg)
  expect(mockConfig).toHaveBeenCalledWith('SheetsWebhookUrl', '')
  expect(fetchMock.mock.calls[0][0]).toBe('https://script.google.com/macros/s/CONFIG/exec')
})

it('prefers the env var when it is set', async () => {
  process.env.GAS_WEBHOOK_URL = 'https://script.google.com/macros/s/ENV/exec'
  await sendEmail(msg)
  expect(mockConfig).not.toHaveBeenCalled()
  expect(fetchMock.mock.calls[0][0]).toBe('https://script.google.com/macros/s/ENV/exec')
})

it('still fails loudly when neither is available', async () => {
  mockConfig.mockResolvedValue('')
  await expect(sendEmail(msg)).rejects.toThrow('GAS_WEBHOOK_URL not set')
  expect(fetchMock).not.toHaveBeenCalled()
})

it('treats a DB error during lookup as "not available", not a crash', async () => {
  mockConfig.mockRejectedValue(new Error('ECONNREFUSED'))
  await expect(sendEmail(msg)).rejects.toThrow('GAS_WEBHOOK_URL not set')
})

describe('Apps Script reports failures in the body, not the status', () => {
  beforeEach(() => { process.env.GAS_WEBHOOK_URL = 'https://script.google.com/macros/s/ENV/exec' })

  it('HTTP 200 with {ok:false} is a failure, not a send', async () => {
    fetchMock.mockResolvedValue({ ok: true, text: async () => '{"ok":false,"error":"Service invoked too many times for one day: email."}' })
    await expect(sendEmail(msg)).rejects.toThrow('GAS email_send failed: Service invoked too many times')
  })

  it('{ok:true} is a send, with the Apps Script email id', async () => {
    fetchMock.mockResolvedValue({ ok: true, text: async () => '{"ok":true,"email_id":"EM-1-2","status":"sent"}' })
    await expect(sendEmail(msg)).resolves.toMatchObject({ provider: 'gas', messageId: 'EM-1-2' })
  })
})

describe('shared webhook secret', () => {
  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body)
  beforeEach(() => { process.env.GAS_WEBHOOK_URL = 'https://script.google.com/macros/s/ENV/exec' })
  afterEach(() => { delete process.env.GAS_WEBHOOK_SECRET })

  it('goes in the body, trimmed (Apps Script cannot read headers)', async () => {
    process.env.GAS_WEBHOOK_SECRET = ' s3cret\n'
    await sendEmail(msg)
    expect(sentBody().secret).toBe('s3cret')
  })

  it('is left out when not configured, so email keeps working before rollout', async () => {
    await sendEmail(msg)
    expect(sentBody()).not.toHaveProperty('secret')
  })

  it('a refusal by the script is a failed send', async () => {
    fetchMock.mockResolvedValue({ ok: true, text: async () => '{"ok":false,"error":"unauthorized"}' })
    await expect(sendEmail(msg)).rejects.toThrow('GAS email_send failed: unauthorized')
  })
})
