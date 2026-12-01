'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { galaTokenKey, type GalaCartResponse } from '@/lib/gala-shared'

export interface GuestForm { firstName: string; lastName: string; memberId: string }
export interface CartForm {
  firstName: string
  lastName:  string
  email:     string
  wechatId:  string
  team:      string
  memberId:  string
  guests:    GuestForm[]
  donation:  string
}

const EMPTY: CartForm = {
  firstName: '', lastName: '', email: '', wechatId: '', team: '', memberId: '', guests: [], donation: '',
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

/** Server error payload → message + machine code, tolerating an HTML login redirect. */
async function readJson(res: Response): Promise<{ ok?: boolean; error?: string; code?: string } & Partial<GalaCartResponse> & { url?: string }> {
  try { return await res.json() } catch { return { ok: false, error: 'Unexpected response from the server.' } }
}

function formFromResponse(d: GalaCartResponse): CartForm {
  const c = d.cart
  if (c) {
    return {
      firstName: c.firstName, lastName: c.lastName, email: c.email, wechatId: c.wechatId ?? '',
      team: c.team ?? '', memberId: c.attendees.find(a => a.isRegistrant)?.memberId ?? '',
      guests: c.attendees.filter(a => !a.isRegistrant)
        .map(a => ({ firstName: a.firstName, lastName: a.lastName, memberId: a.memberId ?? '' })),
      donation: c.donation ? String(c.donation) : '',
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
             wechatId: d.me.wechatId ?? '', memberId: d.me.memberId }
  }
  return EMPTY
}

export function useGalaCart(slug: string) {
  const [data, setData]       = useState<GalaCartResponse | null>(null)
  const [form, setForm]       = useState<CartForm>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy]       = useState<null | 'save' | 'pay' | 'waitlist' | 'delete'>(null)
  const [error, setError]     = useState<{ message: string; code?: string } | null>(null)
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
        else setError({ message: d.error ?? 'Could not load the registration.', code: d.code })
      })
      .catch(() => setError({ message: 'Network error — please refresh.' }))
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
    guests: form.guests.map(g => ({ ...g, memberId: g.memberId || null })),
    donation: Math.max(0, Math.round((parseFloat(form.donation) || 0) * 100) / 100),
  }), [form])

  /** Save the draft. Resolves true on success. */
  const save = useCallback(async (): Promise<boolean> => {
    setBusy('save'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/cart`, { method: 'PUT', headers: headers(), body: body() })
      const d = await readJson(res)
      if (!res.ok || !d.ok) { setError({ message: d.error ?? 'Could not save.', code: d.code }); return false }
      apply(d as GalaCartResponse)
      if (d.resumeToken) setNotice('link_sent')
      return true
    } catch {
      setError({ message: 'Network error — your changes were not saved.' }); return false
    } finally { setBusy(null) }
  }, [slug, headers, body, apply])

  /** Save (if needed), then open Stripe Checkout. */
  const pay = useCallback(async () => {
    if ((dirty || !data?.cart) && !(await save())) return
    setBusy('pay'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/checkout`, { method: 'POST', headers: headers() })
      const d = await readJson(res)
      if (res.ok && d.ok && d.url) { window.location.href = d.url; return }
      setError({ message: d.error ?? 'Could not start payment.', code: d.code })
    } catch {
      setError({ message: 'Network error — please try again.' })
    }
    setBusy(null)
  }, [dirty, data, save, slug, headers])

  const joinWaitlist = useCallback(async () => {
    setBusy('waitlist'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/waitlist`, { method: 'POST', headers: headers() })
      const d = await readJson(res)
      if (res.ok && d.ok) apply(d as GalaCartResponse)
      else setError({ message: d.error ?? 'Could not join the waitlist.', code: d.code })
    } catch { setError({ message: 'Network error — please try again.' }) }
    finally { setBusy(null) }
  }, [slug, headers, apply])

  const discard = useCallback(async () => {
    setBusy('delete'); setError(null)
    try {
      const res = await fetch(`/api/gala/${slug}/cart`, { method: 'DELETE', headers: headers() })
      const d = await readJson(res)
      if (!res.ok || !d.ok) { setError({ message: d.error ?? 'Could not delete.', code: d.code }); return }
      const hadPaid = (data?.paidOrders.length ?? 0) > 0
      if (!hadPaid) { clearToken(slug); tokenRef.current = null }
      const reload = await fetch(`/api/gala/${slug}/cart`, { headers: headers(), cache: 'no-store' }).then(readJson)
      if (reload.ok && reload.event) apply(reload as GalaCartResponse)
    } catch { setError({ message: 'Network error — please try again.' }) }
    finally { setBusy(null) }
  }, [slug, headers, data, apply])

  return { data, form, update, loading, busy, error, notice, dirty, save, pay, joinWaitlist, discard,
           hasToken: () => tokenRef.current != null }
}
