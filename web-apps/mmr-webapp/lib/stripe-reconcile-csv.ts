// lib/stripe-reconcile-csv.ts — one CSV line per booking line (a gala charge
// with a donation is two lines, each with its share of the fee), so the
// bookkeeper can pivot fees by category. Unbooked charges and refunds get one
// line each. Amounts in dollars.
import type { ReconReport } from '@/lib/stripe-reconcile-shared'

const HEADER = ['stripe_txn', 'created_utc', 'stripe_type', 'stripe_status', 'payment_intent',
  'stripe_gross', 'stripe_fee', 'stripe_net', 'category', 'payment_type', 'line_amount', 'line_fee',
  'line_net', 'member_id', 'member_name', 'gala_order', 'issue']

const usd = (c: number) => (c / 100).toFixed(2)

export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v)
  // Spreadsheet formula injection: a cell starting with = + - @ runs as a formula
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function reconToCsv(r: ReconReport): string {
  const out = [HEADER.join(',')]
  for (const row of r.rows) {
    const t = row.txn
    const base = [t.id, new Date(t.created * 1000).toISOString(), t.type, t.status, t.paymentIntentId,
      usd(t.amountCents), usd(t.feeCents), usd(t.netCents)]
    const lines = row.lines.length ? row.lines : [null]
    lines.forEach((l, i) => {
      // Stripe totals on the first line only, so summing the column is safe
      const head = i === 0 ? base : [t.id, base[1], t.type, t.status, t.paymentIntentId, '', '', '']
      const cat = l?.category ?? (row.kind === 'refund' ? 'Refund' : '')
      out.push([...head, cat, l?.paymentType ?? '', l ? usd(l.amountCents) : '', l ? usd(l.feeCents) : '',
        l ? usd(l.amountCents - l.feeCents) : '', l?.memberId ?? '', l?.memberName ?? '',
        row.galaOrderId ?? '', row.issue ?? ''].map(csvCell).join(','))
    })
  }
  return out.join('\r\n') + '\r\n'
}
