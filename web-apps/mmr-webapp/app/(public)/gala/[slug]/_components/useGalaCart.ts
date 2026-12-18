'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { galaTokenKey, type AgeGroup, type GalaCancelRequest, type GalaCancelResult, type GalaCartResponse } from '@/lib/gala-shared'

/** ageGroup '' = not chosen yet (required before saving) */
export interface GuestForm { firstName: string; lastName: string; memberId: string; email: string; ageGroup: AgeGroup | '' }

/**
 * Guests the form can't save yet: an age group must be picked, and a child
 * under 5 needs no ticket (the row says so and asks to remove it).
 */
export function guestAgeProblem(guests: GuestForm[]): { en: string; zh: string } | null {
  if (guests.some(g => g.ageGroup === 'under5')) {
    return { en: 'Children under 5 don’t need to register — just bring them. Please remove them from the guest list.',
             zh: '5岁以下儿童无需报名，可直接带来年会。请从来宾名单中删除。' }
  }
  if (guests.some(g => !g.ageGroup)) {
    return { en: 'Please choose an age group for every guest.', zh: '请为每位来宾选择年龄段。' }
  }
  return null
}
export interface CartForm {
  firstName: string
  lastName:  string
  email:     string
  wechatId:  string
  team:      string
  memberId:  string
  guests:    GuestForm[]
  donation:  string
  /** editing a paid registration: paid guests to remove, as `${orderId}#${position}` */
  removeGuests: string[]
}

const EMPTY: CartForm = {
  firstName: '', lastName: '', email: '', wechatId: '', team: '', memberId: '', guests: [], donation: '',
  removeGuests: [],
}

// localStorage can throw (private mode, blocked storage) — the page must still work.
function readToken(slug: string): string | null {
  try { return window.localStorage.getItem(galaTokenKey(slug)) } catch { return null }
}
function writeToken(slug: string, token: string) {
  try { window.localStorage.setItem(galaTokenKey(slug), token) } catch { /* ignore */ }
}
function clearToken(slug: string) {
  try { window.localStorage.removeItem(galaTokenKey(slug)) } catch { /* ignore */ }
}

/** A message in both languages; the page shows the one matching the site's language switch. */
export interface GalaMessage { en: string; zh: string; code?: string }

type ApiBody = { ok?: boolean; error?: string; errorZh?: string; code?: string } & Partial<GalaCartResponse> & { url?: string; cancellation?: GalaCancelResult; settled?: boolean }

/** Parse a response body, tolerating an HTML login redirect. */
async function readJson(res: Response): Promise<ApiBody> {
  try { return await res.json() } catch { return { ok: false } }
}

const NETWORK: GalaMessage = { en: 'Network error — please try again.', zh: '网络错误，请重试。' }

/** Server error → bilingual message. Falls back to a generic pair (e.g. a 500 with English only). */
function serverError(d: ApiBody, fallback: GalaMessage): GalaMessage {
  if (d.error && d.errorZh) return { en: d.error, zh: d.errorZh, code: d.code }
  return { ...fallback, code: d.code }
}

function formFromResponse(d: GalaCartResponse): CartForm {
  const c = d.cart
  if (c) {
    return {
      firstName: c.firstName, lastName: c.lastName, email: c.email, wechatId: c.wechatId ?? '',
      team: c.team ?? '', memberId: c.attendees.find(a => a.isRegistrant)?.memberId ?? '',
      guests: c.attendees.filter(a => !a.isRegistrant)
        .map(a => ({ firstName: a.firstName, lastName: a.lastName, memberId: a.memberId ?? '', email: a.email ?? '',
                      ageGroup: (a.priceType === 'youth' ? 'youth' : 'adult') as AgeGroup })),
      donation: c.donation ? String(c.donation) : '',
      removeGuests: c.removals.map(r => `${r.orderId}#${r.position}`),
    }
  }
  const paid = d.paidOrders.find(o => !o.isTopUp)
  if (paid) {
    // A top-up starts with no guests; contact details carry over.
    return { ...EMPTY, firstName: paid.firstName, lastName: paid.lastName, email: paid.email,
             wechatId: paid.wechatId ?? '', team: paid.team ?? '' }
  }
  if (d.me) {
    return { ...EMPTY, firstName: d.me.firstName, lastName: d.me.lastName, email: d.me.email,
             wechatId: d.me.wechatId ?? '', memberId: d.me.memberId, team: d.me.team ?? '' }
  }
  return EMPTY
}

export function useGalaCart(slug: string) {
  const [data, setData]       = useState<GalaCartResponse | null>(null)
  const [form, setForm]       = useState<CartForm>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy]       = useState<null | 'save' | 'pay' | 'waitlist' | 'delete' | 'feedback' | 'cancel'>(null)
  const [cancelled, setCancelled] = useState<GalaCancelResult | null>(null)
  const [error, setError]     = useState<GalaMessage | null>(null)
  const [notice, setNotice]   = useState<string | null>(null)
  const [dirty, setDirty]     = useState(false)
  const tokenRef = useRef<string | null>(null)

  const headers = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' }
    if (tokenRef.current) h['x-gala-token'] = tokenRef.current
    return h
  }, [])

  const apply = useCallback((d: GalaCartResponse) => {
    if (d.resumeToken) { tokenRef.current = d.resumeToken; writeToken(slug, d.resumeToken) }
    setData(d)
    setForm(formFromResponse(d))
    setDirty(false)
  }, [slug])

  // Load: pick up ?t= from an emailed link, store it, strip it from the URL.
  useEffect(() => {
    const url = new URL(window.location.href)
    const fromLink = url.searchParams.get('t')
    if (fromLink) {
      writeToken(slug, fromLink)
      url.searchParams.delete('t')
      window.history.replaceState(null, '', url.toString())
    }
    if (url.searchParams.get('canceled')) setNotice('canceled')
    tokenRef.current = fromLink ?? readToken(slug)

    fetch(`/api/gala/${slug}/cart`, { headers: headers(), cache: 'no-store' })
      .then(readJson)
      .then(d => {
        if (d.ok && d.event) apply(d as GalaCartResponse)
        else setError(serverError(d, { en: 'Could not load the registration.', zh: '无法加载报名信息。' }))
      })
      .catch(() => setError({ en: 'Network error — please refresh.', zh: '网络错误，请刷新页面。' }))
      .finally(() => setLoading(false))
  }, [slug, headers, apply])

  const update = useCallback((patch: Partial<CartForm>) => {
    setForm(f => ({ ...f, ...patch }))
    setDirty(true)
    setError(null)
  }, [])

  const body = useCallback(() => JSON.stringify({
    firstName: form.firstName, lastName: form.lastName, email: form.email,
    wechatId: form.wechatId || null, team: form.team || null, memberId: form.memberId || null,
    guests: form.guests.map(g => ({ ...g, memberId: g.memberId || null, email: g.email.trim() || null,
                                    ageGroup: g.ageGroup === 'youth' ? 'youth' : 'adult' })),
    donation: Math.max(0, Math.round((parseFloat(form.donation) || 0) * 100) / 100),
    removeGuests: form.removeGuests.map(k => {
      const [orderId, position] = k.split('#')
      return { orderId, position: Number(position) }
    }),
  }), [form])

  /** Save the draft. Resolves true on success. */
  const save = useCallback(async (): Promise<boolean> => {
    const ageProblem = guestAgeProblem(form.guests)
    if (ageProblem) { setError(ageProblem); return false }
    setBusy('save'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/cart`, { method: 'PUT', headers: headers(), body: body() })
      const d = await readJson(res)
      if (!res.ok || !d.ok) { setError(serverError(d, { en: 'Could not save.', zh: '保存失败。' })); return false }
      apply(d as GalaCartResponse)
      if (d.resumeToken) setNotice('link_sent')
      return true
    } catch {
      setError({ en: 'Network error — your changes were not saved.', zh: '网络错误，修改未保存。' }); return false
    } finally { setBusy(null) }
  }, [slug, headers, body, apply, form.guests])

  /**
   * Save (if needed), then pay. A real event opens Stripe Checkout; a TEST-RUN
   * event calls /test-pay, which simulates payment and never touches Stripe.
   */
  const pay = useCallback(async () => {
    if ((dirty || !data?.cart) && !(await save())) return
    const isTest = data?.event.isTest === true
    setBusy('pay'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/${isTest ? 'test-pay' : 'checkout'}`, { method: 'POST', headers: headers() })
      const d = await readJson(res)
      if (res.ok && d.ok && d.settled && d.event) { apply(d as GalaCartResponse); setCancelled(d.cancellation ?? null) }
      else if (res.ok && d.ok && isTest && d.event) { apply(d as GalaCartResponse); setNotice('test_paid') }
      else if (res.ok && d.ok && d.url) { window.location.href = d.url; return }
      else setError(serverError(d, { en: 'Could not start payment.', zh: '无法开始付款。' }))
    } catch {
      setError(NETWORK)
    }
    setBusy(null)
  }, [dirty, data, save, slug, headers, apply])

  /** TEST RUN only: send free-text feedback. Resolves true when stored. */
  const sendFeedback = useCallback(async (message: string, name: string): Promise<boolean> => {
    setBusy('feedback'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/feedback`, {
        method: 'POST', headers: headers(), body: JSON.stringify({ message, name: name || null }),
      })
      const d = await readJson(res)
      if (res.ok && d.ok) return true
      setError(serverError(d, { en: 'Could not send feedback.', zh: '反馈发送失败。' }))
    } catch { setError(NETWORK) }
    finally { setBusy(null) }
    return false
  }, [slug, headers])

  const joinWaitlist = useCallback(async () => {
    setBusy('waitlist'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/waitlist`, { method: 'POST', headers: headers() })
      const d = await readJson(res)
      if (res.ok && d.ok) apply(d as GalaCartResponse)
      else setError(serverError(d, { en: 'Could not join the waitlist.', zh: '无法加入候补名单。' }))
    } catch { setError(NETWORK) }
    finally { setBusy(null) }
  }, [slug, headers, apply])

  const discard = useCallback(async () => {
    setBusy('delete'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/cart`, { method: 'DELETE', headers: headers() })
      const d = await readJson(res)
      if (!res.ok || !d.ok) { setError(serverError(d, { en: 'Could not delete.', zh: '删除失败。' })); return }
      const hadPaid = (data?.paidOrders.length ?? 0) > 0
      if (!hadPaid) { clearToken(slug); tokenRef.current = null }
      const reload = await fetch(`/api/gala/${slug}/cart`, { headers: headers(), cache: 'no-store' }).then(readJson)
      if (reload.ok && reload.event) apply(reload as GalaCartResponse)
    } catch { setError(NETWORK) }
    finally { setBusy(null) }
  }, [slug, headers, data, apply])

  /** Paid registration: remove guests or cancel everything (refund − $5). */
  const cancel = useCallback(async (req: GalaCancelRequest) => {
    setBusy('cancel'); setError(null); setCancelled(null)
    try {
      const res = await fetch(`/api/gala/${slug}/cancel`, { method: 'POST', headers: headers(), body: JSON.stringify(req) })
      const d = await readJson(res)
      if (!res.ok || !d.ok || !d.event) { setError(serverError(d, { en: 'Could not cancel.', zh: '取消失败。' })); return }
      if (d.cancellation?.all) { clearToken(slug); tokenRef.current = null }
      apply(d as GalaCartResponse)
      setCancelled(d.cancellation as GalaCancelResult)
    } catch { setError(NETWORK) }
    finally { setBusy(null) }
  }, [slug, headers, apply])

  return { data, form, update, loading, busy, error, notice, dirty, save, pay, joinWaitlist, discard, sendFeedback,
           cancel, cancelled,
           hasToken: () => tokenRef.current != null }
}
