'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'

type State =
  | { kind: 'waiting' }
  | { kind: 'paid'; orderId: string; email: string; attendees: number; total: number }
  | { kind: 'slow' }
  | { kind: 'error' }

const MAX_POLLS = 30      // ~60s: the webhook usually lands within seconds
const INTERVAL_MS = 2000

// Stripe return page. Payment is only confirmed by the webhook, so poll the
// order by its Checkout session id until it reads 'paid'. Every exit path
// stops the loop: success, non-OK response, network error, poll cap, unmount.
export default function DoneClient({ slug }: { slug: string }) {
  const { lang } = useLang()
  const t = (en: string, zh: string) => (lang === 'zh' ? zh : en)
  const [state, setState] = useState<State>({ kind: 'waiting' })

  useEffect(() => {
    const sessionId = new URLSearchParams(window.location.search).get('session_id')
    if (!sessionId) { setState({ kind: 'error' }); return }
    let polls = 0
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const tick = async () => {
      if (stopped) return
      polls++
      try {
        const res = await fetch(`/api/gala/${slug}/order-status?session_id=${encodeURIComponent(sessionId)}`, { cache: 'no-store' })
        const d = await res.json().catch(() => null)
        if (stopped) return
        if (!res.ok || !d?.ok) { setState({ kind: 'error' }); return }
        if (d.status === 'paid') {
          setState({ kind: 'paid', orderId: d.orderId, email: d.email, attendees: d.attendees, total: d.total })
          return
        }
      } catch { if (!stopped) setState({ kind: 'error' }); return }
      if (polls >= MAX_POLLS) { setState({ kind: 'slow' }); return }
      timer = setTimeout(tick, INTERVAL_MS)
    }
    tick()
    return () => { stopped = true; if (timer) clearTimeout(timer) }
  }, [slug])

  return (
    <main className="min-h-screen bg-gradient-to-b from-lantern-blush to-lantern-blush-2 py-16">
      <div className="max-w-lg mx-auto px-4">
        <div className="bg-white rounded-2xl shadow-sm border border-lantern-line p-8 text-center">
          {state.kind === 'waiting' && (
            <>
              <Loader2 className="h-10 w-10 animate-spin text-brand-crimson mx-auto mb-4" />
              <p className="text-lantern-ink">{t('Confirming your payment…', '正在确认付款…')}</p>
            </>
          )}
          {state.kind === 'paid' && (
            <>
              <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto mb-4" />
              <h1 className="text-2xl font-bold text-lantern-ink mb-2">{t('You’re registered!', '报名成功！')}</h1>
              <p className="text-lantern-ink-soft">
                {t(`${state.attendees} attending · $${state.total.toFixed(2)} paid. A confirmation was sent to ${state.email}.`,
                   `共 ${state.attendees} 人出席，已付 $${state.total.toFixed(2)}。确认邮件已发送至 ${state.email}。`)}
              </p>
              <p className="text-xs text-lantern-ink-soft mt-3">{t('Order', '订单号')} {state.orderId}</p>
            </>
          )}
          {state.kind === 'slow' && (
            <p className="text-lantern-ink">
              {t('Your payment went through, but confirmation is taking longer than usual. You will receive an email shortly — no need to pay again.',
                 '付款已完成，但确认比平时慢。您很快会收到确认邮件，请勿重复付款。')}
            </p>
          )}
          {state.kind === 'error' && (
            <p className="text-lantern-ink">
              {t('We could not look up this payment. If you were charged, a confirmation email will follow — please do not pay again.',
                 '无法查询此付款。如已扣款，确认邮件稍后会发送，请勿重复付款。')}
            </p>
          )}
          <a href={`/gala/${slug}`} className="inline-block mt-6 text-brand-crimson underline">
            {t('Back to registration', '返回报名页')}
          </a>
        </div>
      </div>
    </main>
  )
}
