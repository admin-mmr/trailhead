'use client'

import { useCallback, useEffect, useState } from 'react'
import type { AdminEventPayload } from '@/lib/gala/admin-payload'
import type { GalaEventPublic } from '@/lib/gala-shared'
import type { GalaStats } from '@/lib/db/gala/admin'

export type AdminEvent = GalaEventPublic & { status: 'draft' | 'open' | 'closed' }
export type AdminEventSummary = AdminEvent & { stats: GalaStats }
export interface Msg { en: string; zh: string }
export interface ActionOutcome { tone: 'green' | 'amber' | 'red'; msg: Msg }

type ApiBody = Partial<AdminEventPayload> & {
  ok?: boolean; error?: string; errorZh?: string
  reminders?: { sent: number; skipped: number; failed: number; remaining: number } | null
  hard?: { expired: number; paymentInFlight: string[] }
  cancelledOrder?: string
  events?: AdminEventSummary[]
}

async function call(url: string, init?: RequestInit): Promise<ApiBody> {
  try {
    const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json' } })
    const d = await res.json().catch(() => ({ ok: false }))
    return res.ok ? d : { ...d, ok: false }
  } catch {
    return { ok: false, error: 'Network error', errorZh: '网络错误' }
  }
}

function failure(d: ApiBody): ActionOutcome {
  return { tone: 'red', msg: { en: d.error ?? 'Request failed', zh: d.errorZh ?? d.error ?? '操作失败' } }
}

function reminderMsg(r: NonNullable<ApiBody['reminders']>): ActionOutcome {
  const tone = r.failed ? 'amber' : 'green'
  return { tone, msg: {
    en: `Payment reminders: ${r.sent} sent, ${r.skipped} skipped (reminded in the last 12h), ${r.failed} failed`
      + (r.remaining ? `, ${r.remaining} still to send — click "Send reminders" again.` : '.'),
    zh: `付款提醒：已发送 ${r.sent} 封，跳过 ${r.skipped} 封（12 小时内已提醒），失败 ${r.failed} 封`
      + (r.remaining ? `，还有 ${r.remaining} 封未发——请再点一次"发送提醒"。` : '。'),
  } }
}

export function useAdminGala() {
  const [events, setEvents] = useState<AdminEventSummary[]>([])
  const [slug, setSlug] = useState<string | null>(null)
  const [detail, setDetail] = useState<AdminEventPayload | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<ActionOutcome | null>(null)

  useEffect(() => {
    call('/api/admin/gala').then(d => {
      if (!d.ok || !d.events) { setOutcome(failure(d)); return }
      setEvents(d.events)
      setSlug(s => s ?? d.events!.find(e => !e.isTest)?.slug ?? d.events![0]?.slug ?? null)
    })
  }, [])

  const load = useCallback(async (s: string) => {
    const d = await call(`/api/admin/gala/${s}`)
    if (d.ok && d.event) setDetail(d as AdminEventPayload)
    else setOutcome(failure(d))
  }, [])

  useEffect(() => { if (slug) { setDetail(null); setOutcome(null); load(slug) } }, [slug, load])

  /** Run an admin action; the response carries the refreshed payload. */
  const act = useCallback(async (name: string, url: string, body: unknown, method = 'POST') => {
    if (!slug) return
    setBusy(name); setOutcome(null)
    const d = await call(`/api/admin/gala/${slug}${url}`, { method, body: JSON.stringify(body) })
    setBusy(null)
    if (!d.ok || !d.event) { setOutcome(failure(d)); return }
    setDetail(d as AdminEventPayload)
    if (d.hard) {
      const inflight = d.hard.paymentInFlight.length
      setOutcome({ tone: 'green', msg: {
        en: `Registration fully closed. ${d.hard.expired} unpaid order(s) marked expired.`
          + (inflight ? ` ${inflight} payment(s) were already completing at Stripe and will still be recorded as paid.` : ''),
        zh: `报名已完全关闭。${d.hard.expired} 个未付款订单已标记为过期。`
          + (inflight ? `另有 ${inflight} 笔付款在关闭时已在 Stripe 完成，仍会记为已付款。` : ''),
      } })
    } else if (d.cancelledOrder) {
      setOutcome({ tone: 'green', msg: {
        en: `${d.cancelledOrder} cancelled — marked expired. It can no longer be paid and gets no reminders.`,
        zh: `${d.cancelledOrder} 已取消（标记为过期），不能再付款，也不会再收到提醒。`,
      } })
    } else if (d.reminders) {
      setOutcome(reminderMsg(d.reminders))
    } else {
      setOutcome({ tone: 'green', msg: { en: 'Saved.', zh: '已保存。' } })
    }
  }, [slug])

  return { events, slug, setSlug, detail, busy, outcome, act }
}
