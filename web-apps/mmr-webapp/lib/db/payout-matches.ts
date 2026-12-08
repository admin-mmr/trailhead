// ============================================================
// lib/db/payout-matches.ts — who paid / what for, for /admin/payouts
//
// Stripe knows the payment intent (pi_…) and refund (re_…) ids; our DB
// knows the member and the purpose. Every Stripe payment writes a
// gmail_transactions ledger row with TransactionNumber = payment intent,
// and the payments rows hang off it (one per purpose — a gala order with
// an extra contribution has two). Gala refunds are in gala_refunds, not
// payments (chk_payments_amount_nonnegative). Callers MUST have checked
// the admin role.
// ============================================================

import type { RowDataPacket } from 'mysql2'
import { pool } from './connection'
import type { LineMatch } from '@/lib/payouts/breakdown'

const money = (v: unknown) => `$${Number(v).toFixed(2).replace(/\.00$/, '')}`

interface PaymentRow extends RowDataPacket {
  pi: string
  MemberID: string | null
  PaymentType: string | null
  Amount: string
  PaymentMethod: string | null
  memberName: string | null
}
interface GalaOrderRow extends RowDataPacket {
  pi: string
  order_id: string
  slug: string
  first_name: string
  last_name: string
}
interface RefundRow extends RowDataPacket {
  stripe_refund_id: string
  root_order_id: string
  kind: 'remove_guests' | 'cancel_all'
  people: number
  slug: string
  first_name: string | null
  last_name: string | null
  owner_member_id: string | null
  memberName: string | null
}

export async function matchPaymentIntents(ids: string[]): Promise<Map<string, LineMatch>> {
  const out = new Map<string, LineMatch>()
  if (ids.length === 0) return out

  const [pays] = await pool.query<PaymentRow[]>(
    `SELECT g.TransactionNumber AS pi, p.MemberID, p.PaymentType, p.Amount, g.PaymentMethod,
            CONCAT_WS(' ', m.FirstName, m.LastName) AS memberName
       FROM gmail_transactions g
       LEFT JOIN payments p ON p.TransactionNumber = g.TransactionNumber
       LEFT JOIN members  m ON m.MemberID = p.MemberID
      WHERE g.TransactionNumber IN (?)
      ORDER BY p.Amount DESC`, [ids])
  const [gala] = await pool.query<GalaOrderRow[]>(
    `SELECT o.payment_intent_id AS pi, o.order_id, e.slug, o.first_name, o.last_name
       FROM gala_orders o JOIN gala_events e ON e.id = o.event_id
      WHERE o.payment_intent_id IN (?)`, [ids])
  const galaByPi = new Map(gala.map(g => [g.pi, g]))

  for (const r of pays) {
    const cur = out.get(r.pi)
    const part = r.PaymentType ? `${r.PaymentType} ${money(r.Amount)}` : null
    if (cur) {
      if (part) cur.purpose = cur.purpose ? `${cur.purpose} + ${part}` : part
      if (!cur.memberId && r.MemberID) { cur.memberId = r.MemberID; cur.memberName = r.memberName }
      continue
    }
    const g = galaByPi.get(r.pi)
    out.set(r.pi, {
      memberId:    r.MemberID,
      memberName:  r.memberName || (g ? `${g.first_name} ${g.last_name}` : null),
      // A ledger row with no payments row = received but not yet linked to a member.
      purpose:     part ?? 'Received — not linked to a member yet',
      galaOrderId: g?.order_id ?? null,
      galaSlug:    g?.slug ?? null,
      testMode:    r.PaymentMethod === 'Stripe (TEST)',
    })
  }
  // A gala payment whose ledger row is missing would be a webhook failure — still name the order.
  for (const g of gala) {
    if (!out.has(g.pi)) out.set(g.pi, {
      memberId: null, memberName: `${g.first_name} ${g.last_name}`,
      purpose: 'Gala order (no ledger row — check stripe_events)',
      galaOrderId: g.order_id, galaSlug: g.slug, testMode: false,
    })
  }
  return out
}

export async function matchRefunds(ids: string[]): Promise<Map<string, LineMatch>> {
  const out = new Map<string, LineMatch>()
  if (ids.length === 0) return out
  const [rows] = await pool.query<RefundRow[]>(
    `SELECT r.stripe_refund_id, r.root_order_id, r.kind, r.people, e.slug,
            o.first_name, o.last_name, o.owner_member_id,
            CONCAT_WS(' ', m.FirstName, m.LastName) AS memberName
       FROM gala_refunds r
       JOIN gala_events e ON e.id = r.event_id
       LEFT JOIN gala_orders o ON o.order_id = r.root_order_id
       LEFT JOIN members m ON m.MemberID = o.owner_member_id
      WHERE r.stripe_refund_id IN (?)`, [ids])
  for (const r of rows) {
    const who = r.people === 1 ? '1 person' : `${r.people} people`
    out.set(r.stripe_refund_id, {
      memberId:    r.owner_member_id,
      memberName:  r.memberName || [r.first_name, r.last_name].filter(Boolean).join(' ') || null,
      purpose:     r.kind === 'cancel_all' ? `Gala refund — cancelled (${who})` : `Gala refund — removed ${who}`,
      galaOrderId: r.root_order_id,
      galaSlug:    r.slug,
      testMode:    false,
    })
  }
  return out
}
