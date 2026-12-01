'use client'

import { useState } from 'react'
import { FlaskConical, Loader2, MessageSquare } from 'lucide-react'
import { Card, Field, inputCls } from './fields'

type T = (en: string, zh: string) => string

/**
 * Shown on every screen of a TEST-RUN event. Sticky and striped so a tester
 * can never mistake it for the real registration, whichever language is on —
 * the warning itself is always in both.
 */
export function TestRunBanner() {
  return (
    <div
      role="alert"
      className="sticky top-0 z-40 border-y-2 border-amber-500 text-amber-950 text-center px-4 py-2.5 text-sm font-semibold"
      style={{ background: 'repeating-linear-gradient(-45deg,#fde68a 0 14px,#fcd34d 14px 28px)' }}
    >
      <FlaskConical className="inline h-4 w-4 mr-1 -mt-0.5" />
      测试版 TEST RUN — 不会扣款，报名不生效 · No payment is taken and this registration is not real.
    </div>
  )
}

export function FeedbackCard(props: {
  t: T
  busy: boolean
  send: (message: string, name: string) => Promise<boolean>
}) {
  const { t, busy, send } = props
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [sent, setSent] = useState(0)

  const submit = async () => {
    if (!message.trim()) return
    if (await send(message, name)) { setMessage(''); setSent(n => n + 1) }
  }

  return (
    <Card title={t('Your feedback', '您的反馈')}>
      <p className="text-sm text-lantern-ink-soft mb-4">
        {t('Anything confusing, missing or broken? Tell us — you can send as many notes as you like.',
           '有哪里看不懂、缺了什么、或出错了？请告诉我们，可以多次发送。')}
      </p>
      <div className="space-y-3">
        <Field label={t('Your name (optional)', '您的名字（选填）')}>
          <input className={inputCls} value={name} maxLength={100} onChange={e => setName(e.target.value)} />
        </Field>
        <Field label={t('Feedback', '反馈内容')} required>
          <textarea className={`${inputCls} min-h-[110px]`} value={message} maxLength={2000}
            onChange={e => setMessage(e.target.value)} />
        </Field>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button type="button" onClick={submit} disabled={busy || !message.trim()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-lantern-ink text-white font-medium
                     hover:opacity-90 disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquare className="h-4 w-4" />}
          {t('Send feedback', '发送反馈')}
        </button>
        {sent > 0 && <span className="text-sm text-emerald-700">{t('Thanks — received!', '谢谢，已收到！')}</span>}
      </div>
    </Card>
  )
}
