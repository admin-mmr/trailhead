// ============================================================
// lib/gala/admin-payload.ts — the payload every /api/admin/gala/[slug]* route
// returns, so the admin page refreshes from one shape after any action.
// Callers MUST have passed requireAdmin().
// ============================================================

import {
  getGalaEventForAdmin, getGalaStats, listGalaFeedback, listGalaOrders, listRefunds, toPublicEvent,
} from '@/lib/db/gala'

export async function adminEventPayload(slug: string) {
  const ev = await getGalaEventForAdmin(slug)
  const stats = await getGalaStats(ev)
  return {
    event: { ...toPublicEvent(ev, stats.seatsTaken), status: ev.status },
    stats,
    orders:   await listGalaOrders(ev),
    refunds:  await listRefunds(ev.id),
    feedback: ev.isTest ? await listGalaFeedback(ev) : [],
  }
}

export type AdminEventPayload = Awaited<ReturnType<typeof adminEventPayload>>
