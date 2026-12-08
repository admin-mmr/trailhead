// GET /api/admin/stripe/reconcile?from=YYYY-MM-DD&to=YYYY-MM-DD[&format=csv|payouts-csv]
// Stripe balance transactions (gross / fee / net) matched to the membership,
// donation and gala bookings made from them. Admin only, read-only.
// Dates are New York calendar days; `to` is inclusive.
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth/admin'
import { withApiHandler } from '@/lib/api-handler'
import { buildReconciliation } from '@/lib/stripe-reconcile'
import { isYmd } from '@/lib/stripe-reconcile-shared'
import { payoutsToCsv, reconToCsv } from '@/lib/stripe-reconcile-csv'

export const dynamic = 'force-dynamic'

export const GET = withApiHandler(async (req: NextRequest) => {
  await requireAdmin()
  const q = req.nextUrl.searchParams
  const from = q.get('from')
  const to = q.get('to')
  if (!isYmd(from) || !isYmd(to)) {
    return NextResponse.json({ ok: false, error: 'from and to must be YYYY-MM-DD' }, { status: 400 })
  }
  const report = await buildReconciliation(from, to)
  const format = q.get('format')
  if (format === 'csv' || format === 'payouts-csv') {
    const payouts = format === 'payouts-csv'
    return new NextResponse(payouts ? payoutsToCsv(report) : reconToCsv(report), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="stripe-${payouts ? 'payouts' : 'reconciliation'}-${from}-to-${to}.csv"`,
      },
    })
  }
  return NextResponse.json({ ok: true, report })
})
