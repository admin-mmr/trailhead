'use client'

import Link from 'next/link'
import { ArrowRight, Ticket } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { formatLongDate } from '@/lib/date'
import type { OpenRegistration } from '@/lib/db/gala/listing'
import type { MyEventStatus } from '@/lib/my-event-status'

/**
 * "Event registration" — club events taking sign-ups right now (the gala
 * first). Fed by getOpenRegistrations(): only real events that are `open` and
 * before their close, so a hidden/draft or test-run event never shows.
 * Renders nothing when there is nothing to register for.
 */

function useCopy() {
  const { lang } = useLang()
  const zh = lang === 'zh'
  return {
    zh,
    title: (e: OpenRegistration) => (zh && e.titleZh ? e.titleZh : e.titleEn),
    date:  (d: string) => formatLongDate(d, zh ? 'zh-CN' : 'en-US') || d,
    closes: (iso: string) => {
      const d = new Date(iso).toLocaleDateString(zh ? 'zh-CN' : 'en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })
      return zh ? `${d} 截止报名` : `Registration closes ${d}`
    },
  }
}

/** Home page: a band right under the hero. */
export function HomeEventRegistrations({ events }: { events: OpenRegistration[] }) {
  const c = useCopy()
  if (events.length === 0) return null
  return (
    <section className="bg-lantern-blush px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.2em] text-lantern-gold">
          {c.zh ? '活动报名' : 'Event registration'}
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {events.map(e => (
            <Link key={e.slug} href={`/gala/${e.slug}`}
              className="group flex items-center gap-4 rounded-2xl border border-lantern-line bg-white p-5 transition-colors hover:border-lantern-gold-foil">
              <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-brand-crimson/10">
                <Ticket className="h-6 w-6 text-brand-crimson" />
              </div>
              <div className="min-w-0">
                <p className="font-lantern text-lg font-bold leading-snug text-lantern-ink">{c.title(e)}</p>
                <p className="text-sm text-lantern-ink-soft">
                  {c.date(e.eventDate)}{e.venueName ? ` · ${e.venueName}` : ''}
                </p>
                <p className="text-xs text-lantern-ink-soft">{c.closes(e.closesAt)}</p>
              </div>
              <span className="ml-auto whitespace-nowrap rounded-full bg-brand-crimson px-4 py-2 text-sm font-semibold text-white">
                {c.zh ? '报名' : 'Register'} →
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

/** Member dashboard: one card per open event, in the quick-links grid. */
/** What the card's kicker says for the member's standing. */
export const STATUS_LABEL: Record<MyEventStatus, [string, string]> = {
  registered: ["✓ You're registered · view or change", '✓ 您已报名 · 查看或修改'],
  guest:      ["✓ You're registered as a guest", '✓ 已有人为您报名'],
  waitlist:   ["You're on the waitlist", '您在候补名单中'],
  unpaid:     ['Saved, not paid yet · finish & pay', '已保存，尚未付款 · 完成付款'],
  none:       ['Event registration · register now', '活动报名 · 立即报名'],
}

export function PortalEventRegistrations({ events, status = {} }: { events: OpenRegistration[]; status?: Record<string, MyEventStatus> }) {
  const c = useCopy()
  return (
    <>
      {events.map(e => (
        <Link key={e.slug} href={`/gala/${e.slug}`}
          className="card p-5 flex items-center gap-4 hover:border-brand-orange/30 border-2 border-transparent transition-colors">
          <div className="w-12 h-12 bg-brand-crimson/10 rounded-xl flex items-center justify-center flex-shrink-0">
            <Ticket className="h-6 w-6 text-brand-crimson" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-crimson">
              {STATUS_LABEL[status[e.slug] ?? 'none'][c.zh ? 1 : 0]}
            </p>
            <p className="font-semibold text-gray-900">{c.title(e)}</p>
            <p className="text-gray-500 text-sm">{c.date(e.eventDate)} · {c.closes(e.closesAt)}</p>
          </div>
          <ArrowRight className="h-4 w-4 text-gray-400 ml-auto" />
        </Link>
      ))}
    </>
  )
}
