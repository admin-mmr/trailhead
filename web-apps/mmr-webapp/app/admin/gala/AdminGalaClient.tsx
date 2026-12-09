'use client'

import Link from 'next/link'
import { FlaskConical, Loader2, Receipt } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import { formatNY } from '@/lib/gala-time'
import { useAdminGala } from './_components/useAdminGala'
import { StatsTiles } from './_components/StatsTiles'
import { ControlsCard, registrationState } from './_components/ControlsCard'
import { OrdersTable } from './_components/OrdersTable'
import { RefundsCard } from './_components/RefundsCard'

// Admin view of gala registrations — real and test events side by side.
export default function AdminGalaClient() {
  const { lang } = useLang()
  const t = (en: string, zh: string) => (lang === 'zh' ? zh : en)
  const g = useAdminGala()
  const ev = g.detail?.event
  const stateLabel = ev && {
    open:   { text: t(`Open · closes ${formatNY(ev.closesAt, 'en')}`, `报名中 · ${formatNY(ev.closesAt, 'zh')} 截止`), cls: 'bg-emerald-100 text-emerald-800' },
    soft:   { text: t('Closed to new sign-ups · drafts can still pay', '已截止新报名 · 草稿仍可付款'), cls: 'bg-amber-100 text-amber-900' },
    hard:   { text: t('Fully closed · no payments', '已完全关闭 · 不再收款'), cls: 'bg-red-100 text-red-800' },
    hidden: { text: t('Hidden', '已隐藏'), cls: 'bg-gray-200 text-gray-700' },
  }[registrationState(ev)]

  return (
    <main className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-6xl mx-auto px-4 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-lantern-ink">{t('Gala registrations', '年会报名管理')}</h1>
          <Link href="/admin/stripe"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-lantern-line bg-white text-sm text-lantern-ink hover:bg-gray-50">
            <Receipt className="h-4 w-4" /> {t('Stripe fees & reconciliation', 'Stripe 手续费与对账')}
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          {g.events.map(e => (
            <button key={e.slug} type="button" onClick={() => g.setSlug(e.slug)}
              className={`px-4 py-2 rounded-xl text-sm font-medium border ${g.slug === e.slug
                ? 'bg-lantern-ink text-white border-lantern-ink' : 'bg-white border-lantern-line text-lantern-ink'}`}>
              {e.isTest && <FlaskConical className="inline h-4 w-4 mr-1 -mt-0.5" />}
              {e.isTest ? t('TEST RUN', '测试版') : lang === 'zh' && e.titleZh ? e.titleZh : e.titleEn}
              <span className="ml-2 opacity-70">{e.stats.paidPeople}</span>
            </button>
          ))}
        </div>

        {g.outcome && (
          <div role="status" className={`rounded-xl border px-4 py-3 text-sm ${{
            green: 'bg-emerald-50 border-emerald-200 text-emerald-800',
            amber: 'bg-amber-50 border-amber-200 text-amber-900',
            red:   'bg-red-50 border-red-200 text-red-800',
          }[g.outcome.tone]}`}>{t(g.outcome.msg.en, g.outcome.msg.zh)}</div>
        )}

        {!g.detail || !ev ? (
          <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-lantern-ink-soft" /></div>
        ) : (
          <>
            {ev.isTest && (
              <div className="rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
                {t('TEST RUN — simulated payments, no money. These registrations are not real.',
                   '测试版 — 模拟付款，未收任何款项。这些报名不生效。')}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-semibold text-lantern-ink">{lang === 'zh' && ev.titleZh ? ev.titleZh : ev.titleEn}</h2>
              {stateLabel && <span className={`px-3 py-1 rounded-full text-xs font-semibold ${stateLabel.cls}`}>{stateLabel.text}</span>}
            </div>

            <StatsTiles t={t} stats={g.detail.stats} capacity={ev.capacity} isTest={ev.isTest} />
            <ControlsCard t={t} lang={lang} ev={ev} busy={g.busy} act={g.act} />
            <RefundsCard t={t} lang={lang} refunds={g.detail.refunds} busy={g.busy} act={g.act} />
            <OrdersTable t={t} lang={lang} slug={ev.slug} orders={g.detail.orders} busy={g.busy} act={g.act} />

            {ev.isTest && (
              <section className="rounded-2xl border border-lantern-line bg-white p-5">
                <h3 className="font-semibold text-lantern-ink mb-3">
                  {t('Tester feedback', '测试反馈')} ({g.detail.feedback.length})
                </h3>
                {g.detail.feedback.length === 0
                  ? <p className="text-sm text-lantern-ink-soft">{t('No feedback yet.', '暂无反馈。')}</p>
                  : <ul className="space-y-3">
                      {g.detail.feedback.map(f => (
                        <li key={f.id} className="border-l-4 border-amber-300 pl-3">
                          <p className="text-sm whitespace-pre-wrap text-lantern-ink">{f.message}</p>
                          <p className="text-xs text-lantern-ink-soft mt-1">
                            {f.name ?? t('anonymous', '匿名')} · {formatNY(f.createdAt, lang)}{f.orderId ? ` · ${f.orderId}` : ''}
                          </p>
                        </li>
                      ))}
                    </ul>}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  )
}
