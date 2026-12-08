'use client'

import { useCallback, useEffect, useState } from 'react'
import { Download, Loader2, RefreshCw } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import type { ReconReport } from '@/lib/stripe-reconcile-shared'
import { SummaryTiles, CategoryTable } from './_components/Summary'
import { IssuesCard } from './_components/IssuesCard'
import { TxnTable } from './_components/TxnTable'
import { PayoutsCard } from './_components/PayoutsCard'

/** Today in New York as YYYY-MM-DD. */
function nyToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
}

// Stripe ↔ DB reconciliation: what Stripe took in fees for each membership,
// donation and gala payment, and anything that does not line up.
export default function StripeReconcileClient() {
  const { lang } = useLang()
  const t = (en: string, zh: string) => (lang === 'zh' ? zh : en)
  const today = nyToday()
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
  const [to, setTo] = useState(today)
  const [report, setReport] = useState<ReconReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (f: string, tt: string) => {
    setLoading(true); setError(null)
    try {
      const res = await fetch(`/api/admin/stripe/reconcile?from=${f}&to=${tt}`, { cache: 'no-store' })
      const body = await res.json().catch(() => null)
      if (!res.ok || !body?.ok) throw new Error(body?.error ?? `HTTP ${res.status}`)
      setReport(body.report)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load(from, to) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const input = 'rounded-lg border border-lantern-line px-3 py-2 text-sm bg-white'
  return (
    <main className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-6xl mx-auto px-4 space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-lantern-ink">{t('Stripe reconciliation', 'Stripe 对账')}</h1>
          <p className="text-sm text-lantern-ink-soft mt-1">
            {t('Each Stripe payment matched to the membership, donation or gala booking it paid for, with the exact Stripe fee.',
               '每笔 Stripe 收款与对应的会费、捐款或年会订单逐一匹配，并显示 Stripe 实际手续费。')}
          </p>
        </div>

        <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void load(from, to) }}>
          <label className="text-xs text-lantern-ink-soft">{t('From', '开始')}
            <input type="date" className={`${input} block mt-1`} value={from} max={to} onChange={e => setFrom(e.target.value)} />
          </label>
          <label className="text-xs text-lantern-ink-soft">{t('To (inclusive)', '结束（含）')}
            <input type="date" className={`${input} block mt-1`} value={to} min={from} onChange={e => setTo(e.target.value)} />
          </label>
          <button type="submit" disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-lantern-ink text-white text-sm font-medium disabled:opacity-50">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {t('Reconcile', '对账')}
          </button>
          {report && (
            <a href={`/api/admin/stripe/reconcile?from=${report.from}&to=${report.to}&format=csv`}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-lantern-line bg-white text-sm text-lantern-ink">
              <Download className="h-4 w-4" /> CSV
            </a>
          )}
          <span className="text-xs text-lantern-ink-soft">{t('Dates are New York time.', '日期为纽约时间。')}</span>
        </form>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

        {!report ? (
          loading && <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-lantern-ink-soft" /></div>
        ) : (
          <>
            {report.mode === 'test' && (
              <div className="rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
                {t('TEST MODE — this server uses a Stripe test key; figures are test money.',
                   '测试模式 — 当前使用 Stripe 测试密钥，金额均为测试数据。')}
              </div>
            )}
            <SummaryTiles t={t} r={report} />
            <IssuesCard t={t} r={report} />
            <CategoryTable t={t} r={report} />
            <PayoutsCard t={t} r={report} />
            <TxnTable t={t} r={report} />
          </>
        )}
      </div>
    </main>
  )
}
