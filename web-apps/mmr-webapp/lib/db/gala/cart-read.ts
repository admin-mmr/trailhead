// ============================================================
// lib/db/gala/cart-read.ts — find the caller's registration and render it
//
// A "registration" is a ROOT order plus any top-up orders (parent_order_id =
// root) created after the root was paid, for guests added later.
//   • signed-in member → root = their earliest non-cancelled root order
//   • anonymous        → root = the order whose resume_token_hash matches
// The caller's open cart is the root while it is unpaid, otherwise the open
// top-up (if any). Only roots carry a token; top-ups are reached through it.
// ============================================================

import { createHash, randomBytes } from 'crypto'
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { cartTotals, type GalaCartView, type GalaPaidOrderView, type MemberCheck } from '@/lib/gala-shared'
import { OPEN_STATUSES, type GalaAttendeeRow, type GalaCaller, type GalaOrderRow } from './types'

type Queryable = Pool | PoolConnection

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** 32 random bytes, URL-safe — goes into the resume link, never stored raw. */
export function newResumeToken(): string {
  return randomBytes(32).toString('base64url')
}

/** GALA-XXXXXXXX: short enough to read over WeChat, random enough not to guess. */
export function newOrderId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I
  const bytes = randomBytes(8)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += alphabet[bytes[i] % alphabet.length]
  return `GALA-${s}`
}

const ORDER_COLUMNS = `
  order_id, event_id, parent_order_id, owner_member_id, status,
  first_name, last_name, email, wechat_id, team, donation_amount,
  ticket_total, total, stripe_session_id, checkout_expires_at, paid_at, resume_email_sent_at`

function rowToOrder(r: RowDataPacket): GalaOrderRow {
  return {
    orderId:           String(r.order_id),
    eventId:           Number(r.event_id),
    parentOrderId:     r.parent_order_id ?? null,
    ownerMemberId:     r.owner_member_id ?? null,
    status:            r.status,
    firstName:         String(r.first_name ?? ''),
    lastName:          String(r.last_name ?? ''),
    email:             String(r.email ?? ''),
    wechatId:          r.wechat_id ?? null,
    team:              r.team ?? null,
    donation:          Number(r.donation_amount ?? 0),
    ticketTotal:       r.ticket_total == null ? null : Number(r.ticket_total),
    total:             r.total == null ? null : Number(r.total),
    stripeSessionId:   r.stripe_session_id ?? null,
    checkoutExpiresAt: r.checkout_expires_at ?? null,
    paidAt:            r.paid_at ?? null,
    resumeEmailSentAt: r.resume_email_sent_at ?? null,
  }
}

export async function getOrder(orderId: string, db: Queryable = pool): Promise<GalaOrderRow | null> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT ${ORDER_COLUMNS} FROM gala_orders WHERE order_id = ? LIMIT 1`, [orderId])
  return rows[0] ? rowToOrder(rows[0]) : null
}

export async function getAttendees(orderId: string, db: Queryable = pool): Promise<GalaAttendeeRow[]> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT position, is_registrant, first_name, last_name, member_id, price_type, price
       FROM gala_attendees WHERE order_id = ? ORDER BY position`, [orderId])
  return rows.map(r => ({
    position:     Number(r.position),
    isRegistrant: Number(r.is_registrant) === 1,
    firstName:    String(r.first_name),
    lastName:     String(r.last_name),
    memberId:     r.member_id ?? null,
    priceType:    r.price_type,
    price:        Number(r.price),
  }))
}

async function findRoot(eventId: number, caller: GalaCaller): Promise<GalaOrderRow | null> {
  if (caller.memberId) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT ${ORDER_COLUMNS} FROM gala_orders
        WHERE event_id = ? AND owner_member_id = ? AND parent_order_id IS NULL AND status <> 'cancelled'
        ORDER BY (status = 'paid') DESC, created_at ASC LIMIT 1`,
      [eventId, caller.memberId])
    return rows[0] ? rowToOrder(rows[0]) : null
  }
  if (caller.token) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT ${ORDER_COLUMNS} FROM gala_orders
        WHERE event_id = ? AND resume_token_hash = ? AND status <> 'cancelled' LIMIT 1`,
      [eventId, hashToken(caller.token)])
    return rows[0] ? rowToOrder(rows[0]) : null
  }
  return null
}

export interface Registration {
  root:       GalaOrderRow | null
  openCart:   GalaOrderRow | null
  paidOrders: GalaOrderRow[]
}

export async function findRegistration(eventId: number, caller: GalaCaller): Promise<Registration> {
  const root = await findRoot(eventId, caller)
  if (!root) return { root: null, openCart: null, paidOrders: [] }
  if (root.status !== 'paid') return { root, openCart: root, paidOrders: [] }

  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${ORDER_COLUMNS} FROM gala_orders
      WHERE parent_order_id = ? AND status <> 'cancelled' ORDER BY created_at ASC`,
    [root.orderId])
  const children = rows.map(rowToOrder)
  const openCart = [...children].reverse().find(o => OPEN_STATUSES.includes(o.status)) ?? null
  return { root, openCart, paidOrders: [root, ...children.filter(o => o.status === 'paid')] }
}

/** Stored price_type + member_id → what the page shows next to each attendee. */
function storedCheck(a: GalaAttendeeRow): MemberCheck {
  if (a.priceType === 'member') return 'member'
  return a.memberId ? 'inactive' : 'nonmember'
}

export function toCartView(
  order: GalaOrderRow,
  attendees: GalaAttendeeRow[],
  checks?: MemberCheck[]
): GalaCartView {
  const totals = cartTotals(attendees, order.donation)
  return {
    orderId:   order.orderId,
    status:    order.status,
    isTopUp:   order.parentOrderId != null,
    firstName: order.firstName,
    lastName:  order.lastName,
    email:     order.email,
    wechatId:  order.wechatId,
    team:      order.team,
    attendees: attendees.map((a, i) => ({ ...a, check: checks?.[i] ?? storedCheck(a) })),
    memberCount:    totals.memberCount,
    nonmemberCount: totals.nonmemberCount,
    ticketTotal:    totals.ticketTotal,
    donation:       order.donation,
    total:          totals.total,
  }
}

export async function toPaidView(order: GalaOrderRow): Promise<GalaPaidOrderView> {
  const attendees = await getAttendees(order.orderId)
  const totals = cartTotals(attendees, order.donation)
  return {
    orderId:     order.orderId,
    paidAt:      order.paidAt ? new Date(order.paidAt).toISOString() : null,
    isTopUp:     order.parentOrderId != null,
    firstName:   order.firstName,
    lastName:    order.lastName,
    email:       order.email,
    wechatId:    order.wechatId,
    team:        order.team,
    attendees:   attendees.map(a => ({ firstName: a.firstName, lastName: a.lastName, priceType: a.priceType })),
    ticketTotal: order.ticketTotal ?? totals.ticketTotal,
    donation:    order.donation,
    total:       order.total ?? totals.total,
  }
}

/** Number of guests (non-registrant attendees) already paid for on this registration. */
export async function countPaidGuests(paidOrders: GalaOrderRow[]): Promise<number> {
  let n = 0
  for (const o of paidOrders) n += (await getAttendees(o.orderId)).filter(a => !a.isRegistrant).length
  return n
}
