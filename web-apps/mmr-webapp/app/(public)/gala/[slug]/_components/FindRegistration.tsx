'use client'

import { useState } from 'react'

/**
 * "Already registered on another phone?" — for visitors with no login (or a
 * signed-out member) and nothing on this device. Emails a private link to the
 * registrant address. The reply is the same whether or not a registration
 * exists, so this box can't reveal who registered.
 */
export function FindRegistration({ slug, t }: { slug: string; t: (en: string, zh: string) => string }) {
  const [open, setOpen]   = useState(false)
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setState('busy')
    try {
      const res = await fetch(`/api/gala/${slug}/find-registration`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }),
      })
      const d = await res.json().catch(() => ({ ok: false }))
      setState(res.ok && d.ok ? 'sent' : 'error')
    } catch { setState('error') }
  }

  if (!open) {
    return (
      <p className="text-sm text-lantern-ink/80 text-center">
        {t('Already registered on another device?', '已在其他设备上报名？')}{' '}
        <button type="button" className="underline font-medium text-brand-crimson" onClick={() => setOpen(true)}>
          {t('Find my registration', '找回我的报名')}
        </button>
      </p>
    )
  }
  return (
    <form onSubmit={submit} className="rounded-xl border border-lantern-line bg-white/70 p-4 space-y-2">
      <p className="text-sm text-lantern-ink">
        {t('Enter the email you registered with. If we find a registration, we will email you a private link to it.',
           '请输入报名时填写的邮箱。如有报名记录，我们会把专属链接发到该邮箱。')}
      </p>
      {state === 'sent' ? (
        <p className="text-sm text-green-800 bg-green-50 rounded-lg p-3">
          {t('If that email has a registration for this event, a link is on its way. Check your inbox (and spam) in a few minutes.',
             '如该邮箱有本活动的报名，链接已发出。请几分钟后查收邮箱（包括垃圾邮件）。')}
        </p>
      ) : (
        <div className="flex gap-2">
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email"
            className="flex-1 rounded-lg border border-lantern-line px-3 py-2 text-sm" placeholder="you@example.com" />
          <button type="submit" disabled={state === 'busy'}
            className="rounded-lg bg-brand-crimson text-white px-4 py-2 text-sm font-medium disabled:opacity-50">
            {t('Email me the link', '发送链接')}
          </button>
        </div>
      )}
      {state === 'error' && (
        <p className="text-sm text-red-700">{t('Please check the email and try again.', '请检查邮箱后重试。')}</p>
      )}
    </form>
  )
}
