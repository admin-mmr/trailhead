/**
 * @jest-environment node
 */
jest.mock('@/lib/db/connection', () => ({ pool: { execute: jest.fn() } }))

import { pool } from '@/lib/db/connection'
import { logNotification, recordDelivery } from '@/lib/db/notifications'
import { searchEmailLog } from '@/lib/db/email-log'

const exec = pool.execute as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.restoreAllMocks())

describe('logNotification', () => {
  it('keeps the row without the member link when the MemberID is not a member (FK)', async () => {
    exec
      .mockRejectedValueOnce(Object.assign(new Error('fk'), { code: 'ER_NO_REFERENCED_ROW_2' }))
      .mockResolvedValueOnce([{}])
    await logNotification({ memberId: 'A9999', emailType: 'gala_confirmation', recipient: 'g@example.com' })
    expect(exec).toHaveBeenCalledTimes(2)
    expect(exec.mock.calls[1][1][0]).toBeNull()
  })

  it('never throws on other DB errors', async () => {
    exec.mockRejectedValueOnce(new Error('ECONNRESET'))
    await expect(logNotification({ memberId: null, emailType: 'x', recipient: 'r' })).resolves.toBeUndefined()
  })
})

describe('searchEmailLog', () => {
  it('member ID → resolves the member, matches by MemberID OR their address', async () => {
    exec
      .mockResolvedValueOnce([[{ MemberID: 'A0001', FirstName: 'Wendy', LastName: 'Zhou', Email: 'w@example.com' }]])
      .mockResolvedValueOnce([[]])
    const res = await searchEmailLog(' A0001 ')
    expect(res.member).toEqual({ memberId: 'A0001', name: 'Wendy Zhou', email: 'w@example.com' })
    expect(exec.mock.calls[0][0]).toContain('WHERE MemberID = ?')
    expect(exec.mock.calls[1][0]).toContain('(n.MemberID = ? OR n.recipient = ?)')
    expect(exec.mock.calls[1][1]).toEqual(['A0001', 'w@example.com'])
  })

  it('unknown address → plain recipient match, no member', async () => {
    exec.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[]])
    const res = await searchEmailLog('guest@example.com')
    expect(res.member).toBeNull()
    expect(exec.mock.calls[1][0]).toContain('n.recipient = ?')
    expect(exec.mock.calls[1][1]).toEqual(['guest@example.com'])
  })

  it('empty query → latest sends, no member lookup, no params', async () => {
    exec.mockResolvedValueOnce([[]])
    await searchEmailLog('')
    expect(exec).toHaveBeenCalledTimes(1)
    expect(exec.mock.calls[0][1]).toEqual([])
  })

  it('input is always a bound parameter, never spliced into SQL', async () => {
    exec.mockResolvedValueOnce([[]]).mockResolvedValueOnce([[]])
    await searchEmailLog("x' OR 1=1 --")
    expect(exec.mock.calls[1][0]).not.toContain('1=1')
  })
})

// MIGRATION_V043 adds notification_log.provider/provider_message_id. Code may
// deploy before the SQL runs, so every touch of those columns must degrade.
describe('provider columns before V043 is applied', () => {
  const badField = () => Object.assign(new Error("Unknown column 'provider'"), { code: 'ER_BAD_FIELD_ERROR' })

  it('logNotification writes the provider when the columns exist', async () => {
    exec.mockResolvedValueOnce([{}])
    await logNotification({
      memberId: null, emailType: 'welcome', recipient: 'r@x.org', provider: 'acs', providerMessageId: 'op-1',
    })
    expect(exec).toHaveBeenCalledTimes(1)
    expect(exec.mock.calls[0][0]).toContain('provider_message_id')
    expect(exec.mock.calls[0][1].slice(-2)).toEqual(['acs', 'op-1'])
  })

  it('logNotification retries without the columns, keeping the row', async () => {
    exec.mockRejectedValueOnce(badField()).mockResolvedValueOnce([{}])
    await logNotification({ memberId: null, emailType: 'welcome', recipient: 'r@x.org', provider: 'acs' })
    expect(exec).toHaveBeenCalledTimes(2)
    expect(exec.mock.calls[1][0]).not.toContain('provider')
  })

  it('recordDelivery never throws — a failed stamp must not undo a sent row', async () => {
    exec.mockRejectedValueOnce(badField())
    await expect(recordDelivery(42, { provider: 'acs', messageId: 'op' })).resolves.toBeUndefined()
    exec.mockRejectedValueOnce(new Error('ECONNRESET'))
    await expect(recordDelivery(42, { provider: 'acs', messageId: 'op' })).resolves.toBeUndefined()
  })

  it('searchEmailLog still loads the page without the columns', async () => {
    exec.mockRejectedValueOnce(badField()).mockResolvedValueOnce([[{ recipient: 'r@x.org', provider: null }]])
    const result = await searchEmailLog('')
    expect(result.rows).toHaveLength(1)
    expect(exec.mock.calls[1][0]).toContain('NULL AS provider')
  })
})
