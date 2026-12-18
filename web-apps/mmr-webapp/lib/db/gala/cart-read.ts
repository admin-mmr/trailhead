// ============================================================
// lib/db/gala/cart-read.ts — find the caller's registration and render it
//
// A "registration" is a ROOT order plus any top-up orders (parent_order_id =
// root) created after the root was paid, for guests added later.
//   • signed-in member → root = their earliest non-cancelled root order
//   • anonymous        → root = the order a gala_order_tokens row points at
// The caller's open cart is the root while it is unpaid, otherwise the open
// top-up (if any). Only roots carry tokens; top-ups are reached through them.
// An 'expired' root (hard close) is reported but never reopened as a cart.
// ============================================================

import { createHash, randomBytes } from 'crypto'
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { pool } from '@/lib/db/connection'
import { cartTotals, changeTotals, type GalaCartView, type GalaPaidOrderView, type MemberCheck } from '@/lib/gala-shared'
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

/** Order columns, optionally qualified with a table alias. Times come back as UTC ISO strings. */
export function orderColumns(alias = ''): string {
  const a = alias ? `${alias}.` : ''
  const plain = ['order_id', 'event_id', 'parent_order_id', 'owner_member_id', 'status', 'first_name',
    'last_name', 'email', 'wechat_id', 'team', 'donation_amount', 'ticket_total', 'credit_amount', 'total', 'stripe_session_id']
  const times = ['checkout_expires_at', 'paid_at', 'created_at']
  return [
    ...plain.map(c => `${a}${c}`),
    ...times.map(c => `DATE_FORMAT(${a}${c}, '%Y-%m-%dT%H:%i:%sZ') AS ${c}`),
  ].join(', ')
}
const ORDER_COLUMNS = orderColumns()

export function rowToOrder(r: RowDataPacket): GalaOrderRow {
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
    creditAmount:      Number(r.credit_amount ?? 0),
    total:             r.total == null ? null : Number(r.total),
    stripeSessionId:   r.stripe_session_id ?? null,
    checkoutExpiresAt: r.checkout_expires_at ?? null,
    paidAt:            r.paid_at ?? null,
    createdAt:         String(r.created_at),
  }
}

export async function getOrder(orderId: string, db: Queryable = pool): Promise<GalaOrderRow | null> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT ${ORDER_COLUMNS} FROM gala_orders WHERE order_id = ? LIMIT 1`, [orderId])
  return rows[0] ? rowToOrder(rows[0]) : null
}

export async function getAttendees(orderId: string, db: Queryable = pool): Promise<GalaAttendeeRow[]> {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT position, is_registrant, first_name, last_name, email, member_id, price_type, price
       FROM gala_attendees WHERE order_id = ? AND cancelled_at IS NULL ORDER BY position`, [orderId])
  return rows.map(r => ({
    position:     Number(r.position),
    isRegistrant: Number(r.is_registrant) === 1,
    firstName:    String(r.first_name),
    lastName:     String(r.last_name),
    email:        r.email ? String(r.email) : null,
    memberId:     r.member_id ?? null,
    priceType:    r.price_type,
    price:        Number(r.price),
  }))
}

/** Store a new link token for an order; returns the raw token (never stored). */
export async function addOrderToken(
  orderId: string, purpose: 'resume' | 'reminder', db: Queryable = pool
): Promise<string> {
  const token = newResumeToken()
  await db.execute('INSERT INTO gala_order_tokens (token_hash, order_id, purpose) VALUES (?, ?, ?)',
    [hashToken(token), orderId, purpose])
  return token
}

// Paid first, then a live cart, then an expired one — so a member who was
// expired by a hard close and registers again after a reopen sees the new cart.
const ROOT_PRIORITY = `CASE o.status WHEN 'paid' THEN 0 WHEN 'expired' THEN 2 ELSE 1 END, o.created_at DESC`

async function findRoot(eventId: number, caller: GalaCaller): Promise<GalaOrderRow | null> {
  const cols = orderColumns('o')
  if (caller.memberId) {
    // Their own orders (made while signed in) — and a registration made while
    // signed OUT that names them as the registrant. The registrant's member_id
    // is stored only after MemberID + last name were verified, so a member who
    // registered without logging in finds it here once they sign in.
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT ${cols} FROM gala_orders o
        WHERE o.event_id = ? AND o.parent_order_id IS NULL AND o.status <> 'cancelled'
          AND (o.owner_member_id = ?
               OR (o.owner_member_id IS NULL AND o.status = 'paid' AND EXISTS (
                     SELECT 1 FROM gala_attendees a
                      WHERE a.order_id = o.order_id AND a.is_registrant = 1 AND a.member_id = ?)))
        ORDER BY ${ROOT_PRIORITY} LIMIT 1`,
      [eventId, caller.memberId, caller.memberId])
    return rows[0] ? rowToOrder(rows[0]) : null
  }
  if (caller.token) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT ${cols} FROM gala_orders o
         JOIN gala_order_tokens t ON t.order_id = o.order_id
        WHERE o.event_id = ? AND t.token_hash = ? AND o.status <> 'cancelled' LIMIT 1`,
      [eventId, hashToken(caller.token)])
    return rows[0] ? rowToOrder(rows[0]) : null
  }
  return null
}

export interface Registration {
  root:       GalaOrderRow | null
  openCart:   GalaOrderRow | null
  paidOrders: GalaOrderRow[]
  /** an unpaid order of the caller's was expired by a hard close */
  expired:    boolean
}

export async function findRegistration(eventId: number, caller: GalaCaller): Promise<Registration> {
  const root = await findRoot(eventId, caller)
  if (!root) return { root: null, openCart: null, paidOrders: [], expired: false }
  if (root.status === 'expired') return { root, openCart: null, paidOrders: [], expired: true }
  if (root.status !== 'paid') return { root, openCart: root, paidOrders: [], expired: false }

  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${ORDER_COLUMNS} FROM gala_orders
      WHERE parent_order_id = ? AND status <> 'cancelled' ORDER BY created_at ASC`,
    [root.orderId])
  const children = rows.map(rowToOrder)
  const openCart = [...children].reverse().find(o => OPEN_STATUSES.includes(o.status)) ?? null
  return {
    root, openCart,
    paidOrders: [root, ...children.filter(o => o.status === 'paid')],
    expired: !openCart && children.some(o => o.status === 'expired'),
  }
}

/** Stored price_type + member_id → what the page shows next to each attendee. */
function storedCheck(a: GalaAttendeeRow): MemberCheck {
  if (a.priceType === 'member') return 'member'
  // youth price is not about membership; a stored member_id was verified
  if (a.priceType === 'youth') return a.memberId ? 'member' : 'nonmember'
  return a.memberId ? 'inactive' : 'nonmember'
}

export function toCartView(
  order: GalaOrderRow,
  attendees: GalaAttendeeRow[],
  opts: { canPay: boolean; checks?: MemberCheck[]; removals?: GalaCartView['removals'] }
): GalaCartView {
  const isTopUp = order.parentOrderId != null
  const removals = opts.removals ?? []
  const { checks } = opts
  const totals = cartTotals(attendees, order.donation)
  return {
    orderId:   order.orderId,
    status:    order.status,
    canPay:    opts.canPay,
    isTopUp,
    firstName: order.firstName,
    lastName:  order.lastName,
    email:     order.email,
    wechatId:  order.wechatId,
    team:      order.team,
    attendees: attendees.map((a, i) => ({ ...a, check: checks?.[i] ?? storedCheck(a) })),
    memberCount:    totals.memberCount,
    nonmemberCount: totals.nonmemberCount,
    youthCount:     totals.youthCount,
    ticketTotal:    totals.ticketTotal,
    donation:       order.donation,
    total:          isTopUp ? changeTotals(attendees, removals, order.donation).charge : totals.total,
    removals,
    change:         isTopUp ? changeTotals(attendees, removals, order.donation) : null,
  }
}

export async function toPaidView(order: GalaOrderRow): Promise<GalaPaidOrderView> {
  const attendees = await getAttendees(order.orderId)
  const totals = cartTotals(attendees, order.donation)
  return {
    orderId:     order.orderId,
    paidAt:      order.paidAt,
    isTopUp:     order.parentOrderId != null,
    firstName:   order.firstName,
    lastName:    order.lastName,
    email:       order.email,
    wechatId:    order.wechatId,
    team:        order.team,
    attendees:   attendees.map(a => ({ position: a.position, isRegistrant: a.isRegistrant, firstName: a.firstName,
                                       lastName: a.lastName, priceType: a.priceType, price: a.price })),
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

/**
 * The registration whose REGISTRANT email is `email` (for "find my
 * registration"). Paid first, then a live draft. The column is
 * utf8mb4_unicode_ci (case-insensitive); the input is trimmed in JS, never
 * the column.
 */
export async function findRootByEmail(eventId: number, email: string): Promise<GalaOrderRow | null> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT ${orderColumns('o')} FROM gala_orders o
      WHERE o.event_id = ? AND o.parent_order_id IS NULL AND o.email = ?
        AND o.status IN ('paid','draft','checkout','waitlist')
      ORDER BY ${ROOT_PRIORITY} LIMIT 1`,
    [eventId, email.trim()])
  return rows[0] ? rowToOrder(rows[0]) : null
}
