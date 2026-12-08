// GET /api/admin/payouts/[id]/export — admin only. CSV of every payment,
// refund and fee inside one Stripe payout (= one bank deposit), with the
// member and purpose from our DB. For the treasurer's bank reconciliation.
import { requireAdmin } from '@/lib/auth/admin'
import { withApiHandler } from '@/lib/api-handler'
import { httpError } from '@/lib/http-error'
import { payoutCsv } from '@/lib/payouts/breakdown'
import { getPayoutBreakdown, isPayoutId } from '@/lib/payouts/stripe'

export const dynamic = 'force-dynamic'

export const GET = withApiHandler(async (_req: Request, { params }: { params: { id: string } }) => {
  await requireAdmin()
  if (!isPayoutId(params.id)) throw httpError(400, 'Invalid payout id')
  const { payout, rows } = await getPayoutBreakdown(params.id)
  return new Response(payoutCsv(payout, rows), {
    headers: {
      'Content-Type':        'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="stripe-payout-${payout.arrivalDate}-${payout.id}.csv"`,
      'Cache-Control':       'no-store',
    },
  })
})
