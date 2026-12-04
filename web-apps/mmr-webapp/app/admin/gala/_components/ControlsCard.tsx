'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { formatNY, nyLocalToUtcIso, utcIsoToNyLocal } from '@/lib/gala-time'
import type { AdminEvent } from './useAdminGala'

type T = (en: string, zh: string) => string
type Act = (name: string, url: string, body: unknown, method?: string) => Promise<void>

const btn = 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50'

export function registrationState(ev: AdminEvent): 'open' | 'soft' | 'hard' | 'hidden' {
  if (ev.status === 'draft') return 'hidden'
  if (ev.status === 'closed') return 'hard'
  return ev.registrationOpen ? 'open' : 'soft'
}

export function ControlsCard(props: { t: T; lang: string; ev: AdminEvent; busy: string | null; act: Act }) {
  const { t, lang, ev, busy, act } = props
  const state = registrationState(ev)
  const [closeAt, setCloseAt] = useState(utcIsoToNyLocal(ev.closesAt))
  const [capacity, setCapacity] = useState(String(ev.capacity))
  const [cancelBy, setCancelBy] = useState(ev.cancelDeadline ? utcIsoToNyLocal(ev.cancelDeadline) : '')
  const [remindOnClose, setRemindOnClose] = useState(true)
  const [forceRemind, setForceRemind] = useState(false)
  useEffect(() => { setCloseAt(utcIsoToNyLocal(ev.closesAt)); setCapacity(String(ev.capacity)) }, [ev.closesAt, ev.capacity])
  useEffect(() => { setCancelBy(ev.cancelDeadline ? utcIsoToNyLocal(ev.cancelDeadline) : '') }, [ev.cancelDeadline])
  const saveCancelBy = (off: boolean) => {
    const iso = off ? null : nyLocalToUtcIso(cancelBy)
    if (off || iso) act('cancelBy', '', { cancelDeadline: iso }, 'PATCH')
  }

  const spin = (name: string) => busy === name && <Loader2 className="h-4 w-4 animate-spin" />
  const saveClose = () => {
    const iso = nyLocalToUtcIso(closeAt)
    if (iso) act('closesAt', '', { closesAt: iso }, 'PATCH')
  }
  const hardClose = () => {
    const ok = window.confirm(t(
      'HARD CLOSE: nobody can pay any more — not even people who started before. Open payment pages are cancelled and all unpaid registrations become EXPIRED. Paid registrations are not affected. Continue?',
      '完全关闭：之后任何人都不能再付款（包括截止前已开始报名的人）。正在进行的付款页会被取消，所有未付款的报名都会变为"已过期"。已付款的报名不受影响。确定继续吗？'))
    if (ok) act('hard', '/close', { mode: 'hard' })
  }
  const softClose = () => {
    const ok = window.confirm(t(
      `Close to NEW registrations now? People who already started a draft can still finish and pay until the event day.${remindOnClose ? ' They will each get an email asking them to pay.' : ''}`,
      `现在停止接受新报名？已开始填写草稿的人仍可在活动当天前完成付款。${remindOnClose ? '系统会给他们每人发一封付款提醒邮件。' : ''}`))
    if (ok) act('soft', '/close', { mode: 'soft', remind: remindOnClose })
  }

  return (
    <section className="rounded-2xl border border-lantern-line bg-white p-5 space-y-5">
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block">
          <span className="block text-sm font-medium text-lantern-ink mb-1">
            {t('Registration closes (New York time)', '报名截止时间（纽约时间）')}
          </span>
          <div className="flex gap-2">
            <input type="datetime-local" value={closeAt} onChange={e => setCloseAt(e.target.value)}
              className="flex-1 px-3 py-2 border border-lantern-line rounded-xl" />
            <button type="button" onClick={saveClose} disabled={!!busy} className={`${btn} border border-lantern-line`}>
              {spin('closesAt')}{t('Save', '保存')}
            </button>
          </div>
          <span className="block text-xs text-lantern-ink-soft mt-1">
            {t(`Now: ${formatNY(ev.closesAt, 'en')}. Move it later to extend, earlier to close sooner. Drafts started before this time can still pay afterwards.`,
               `当前：${formatNY(ev.closesAt, 'zh')}。往后改即延长，往前改即提前截止。截止前已开始的草稿，截止后仍可付款。`)}
          </span>
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-lantern-ink mb-1">{t('Capacity (seats)', '名额上限')}</span>
          <div className="flex gap-2">
            <input type="number" min={1} value={capacity} onChange={e => setCapacity(e.target.value)}
              className="flex-1 px-3 py-2 border border-lantern-line rounded-xl" />
            <button type="button" disabled={!!busy} className={`${btn} border border-lantern-line`}
              onClick={() => act('capacity', '', { capacity: parseInt(capacity, 10) }, 'PATCH')}>
              {spin('capacity')}{t('Save', '保存')}
            </button>
          </div>
        </label>
      </div>

      <label className="block border-t border-lantern-line pt-4">
        <span className="block text-sm font-medium text-lantern-ink mb-1">
          {t('Cancellations allowed until (New York time)', '允许取消报名截至（纽约时间）')}
        </span>
        <div className="flex flex-wrap gap-2">
          <input type="datetime-local" value={cancelBy} onChange={e => setCancelBy(e.target.value)}
            className="flex-1 min-w-[12rem] px-3 py-2 border border-lantern-line rounded-xl" />
          <button type="button" onClick={() => saveCancelBy(false)} disabled={!!busy || !cancelBy}
            className={`${btn} border border-lantern-line`}>{spin('cancelBy')}{t('Save', '保存')}</button>
          {ev.cancelDeadline && (
            <button type="button" onClick={() => saveCancelBy(true)} disabled={!!busy}
              className={`${btn} border border-lantern-line`}>{t('Turn off', '关闭取消')}</button>
          )}
        </div>
        <span className="block text-xs text-lantern-ink-soft mt-1">
          {ev.cancelDeadline
            ? t(`On until ${formatNY(ev.cancelDeadline, 'en')}. Paid registrants can cancel or remove guests; the card is refunded tickets − $5, the extra contribution is kept.`,
                `开放至 ${formatNY(ev.cancelDeadline, 'zh')}。已付款者可取消报名或删除来宾；退款为门票 − $5，额外捐款不退。`)
            : t('Off — nobody can cancel. Set a date to allow cancellations with refund (tickets − $5).',
                '未开放——任何人都不能取消。设置日期后可取消并退款（门票 − $5）。')}
        </span>
      </label>

      <div className="border-t border-lantern-line pt-4 grid gap-4 lg:grid-cols-3">
        <div>
          <h3 className="text-sm font-semibold text-lantern-ink">{t('Payment reminders', '付款提醒')}</h3>
          <p className="text-xs text-lantern-ink-soft my-1">
            {t('Email everyone with an unpaid draft that can still be paid.', '给所有仍可付款的未付款草稿发提醒邮件。')}
          </p>
          <label className="flex items-center gap-2 text-xs mb-2">
            <input type="checkbox" checked={forceRemind} onChange={e => setForceRemind(e.target.checked)} />
            {t('Include people reminded in the last 12h', '包括 12 小时内已提醒过的人')}
          </label>
          <button type="button" disabled={!!busy || state === 'hard' || state === 'hidden'}
            onClick={() => act('remind', '/remind', { force: forceRemind })}
            className={`${btn} bg-lantern-ink text-white`}>{spin('remind')}{t('Send reminders', '发送提醒')}</button>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-lantern-ink">{t('Close early', '提前截止')}</h3>
          <p className="text-xs text-lantern-ink-soft my-1">
            {t('Stops new sign-ups now. Existing drafts can still pay (late check-in).', '立即停止新报名，已有草稿仍可付款。')}
          </p>
          <label className="flex items-center gap-2 text-xs mb-2">
            <input type="checkbox" checked={remindOnClose} onChange={e => setRemindOnClose(e.target.checked)} />
            {t('Email unpaid drafts to pay', '同时提醒未付款的人付款')}
          </label>
          <button type="button" onClick={softClose} disabled={!!busy || state !== 'open'}
            className={`${btn} bg-amber-500 text-white`}>{spin('soft')}{t('Close now', '立即截止')}</button>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-lantern-ink">{t('Hard close', '完全关闭')}</h3>
          <p className="text-xs text-lantern-ink-soft my-1">
            {t('No more payments at all. Unpaid registrations become expired.', '不再接受任何付款，未付款的报名变为已过期。')}
          </p>
          {state === 'hard' ? (
            <button type="button" disabled={!!busy} onClick={() => act('reopen', '', { status: 'open' }, 'PATCH')}
              className={`${btn} border border-lantern-line mt-6`}>{spin('reopen')}{t('Reopen', '重新开放')}</button>
          ) : (
            <button type="button" onClick={hardClose} disabled={!!busy || state === 'hidden'}
              className={`${btn} bg-red-600 text-white mt-6`}>{spin('hard')}{t('Hard close', '完全关闭')}</button>
          )}
        </div>
      </div>

      <div className="border-t border-lantern-line pt-3 text-xs text-lantern-ink-soft flex flex-wrap items-center gap-3">
        <span>{lang === 'zh' ? '报名页面：' : 'Public page:'}</span>
        <a href={`/gala/${ev.slug}`} target="_blank" rel="noreferrer" className="underline">/gala/{ev.slug}</a>
        <button type="button" disabled={!!busy || state === 'hard'} className="underline disabled:opacity-40"
          onClick={() => act('visibility', '', { status: state === 'hidden' ? 'open' : 'draft' }, 'PATCH')}>
          {state === 'hidden' ? t('Show page', '显示页面') : t('Hide page', '隐藏页面')}
        </button>
      </div>
    </section>
  )
}
