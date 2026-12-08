/** Contract tests for GET /api/admin/stripe/reconcile — admin-only, read-only. */
jest.mock('next/server', () => {
  class NextResponse {
    status: number; body: unknown; headers: Record<string, string>
    constructor(body: unknown, init?: { status?: number; headers?: Record<string, string> }) {
      this.body = body; this.status = init?.status ?? 200; this.headers = init?.headers ?? {}
    }
    static json(body: unknown, init?: { status?: number }) { return { status: init?.status ?? 200, body } }
  }
  return { NextRequest: class {}, NextResponse }
})
jest.mock('@/lib/auth/admin', () => ({ requireAdmin: jest.fn() }))
jest.mock('@/lib/telemetry', () => ({ trackException: jest.fn() }))
jest.mock('@/lib/stripe-reconcile', () => ({ buildReconciliation: jest.fn() }))

import { GET } from '@/app/api/admin/stripe/reconcile/route'
import { requireAdmin } from '@/lib/auth/admin'
import { buildReconciliation } from '@/lib/stripe-reconcile'

type Res = { status: number; body: any; headers?: Record<string, string> }
const get = GET as unknown as (req: unknown) => Promise<Res>
const req = (qs: string) => ({ url: 'http://x/api/admin/stripe/reconcile', nextUrl: { searchParams: new URLSearchParams(qs) } })
const empty = {
  from: '2026-12-01', to: '2026-12-07', mode: 'live', rows: [], payments: { count: 0, grossCents: 0, feeCents: 0, netCents: 0 },
  refunds: { count: 0, grossCents: 0, feeCents: 0, netCents: 0 }, byCategory: [], otherByType: [], missingInStripe: [], payouts: [], issueCount: 0,
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(requireAdmin as jest.Mock).mockResolvedValue({ email: 'a@b.c' })
  ;(buildReconciliation as jest.Mock).mockResolvedValue(empty)
})

it('refuses non-admins before touching Stripe', async () => {
  ;(requireAdmin as jest.Mock).mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }))
  const res = await get(req('from=2026-12-01&to=2026-12-07'))
  expect(res.status).toBe(403)
  expect(buildReconciliation).not.toHaveBeenCalled()
})

it('400s on malformed dates', async () => {
  const res = await get(req('from=2026-12-01&to=yesterday'))
  expect(res.status).toBe(400)
  expect(buildReconciliation).not.toHaveBeenCalled()
})

it('returns the report as JSON', async () => {
  const res = await get(req('from=2026-12-01&to=2026-12-07'))
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ ok: true, report: empty })
  expect(buildReconciliation).toHaveBeenCalledWith('2026-12-01', '2026-12-07')
})

it('serves CSV as an attachment', async () => {
  const res = await get(req('from=2026-12-01&to=2026-12-07&format=csv'))
  expect(res.headers?.['Content-Type']).toMatch(/text\/csv/)
  expect(res.headers?.['Content-Disposition']).toContain('stripe-reconciliation-2026-12-01-to-2026-12-07.csv')
  expect(String(res.body)).toMatch(/^stripe_txn,/)
})

it('passes a range error from the builder through as 400', async () => {
  ;(buildReconciliation as jest.Mock).mockRejectedValue(Object.assign(new Error('Range is limited to 400 days'), { status: 400 }))
  const res = await get(req('from=2020-01-01&to=2026-12-07'))
  expect(res).toMatchObject({ status: 400, body: { error: 'Range is limited to 400 days' } })
})

it('serves the payouts CSV', async () => {
  const res = await get(req('from=2026-12-01&to=2026-12-07&format=payouts-csv'))
  expect(res.headers?.['Content-Disposition']).toContain('stripe-payouts-2026-12-01-to-2026-12-07.csv')
  expect(String(res.body)).toMatch(/^payout_id,/)
})
