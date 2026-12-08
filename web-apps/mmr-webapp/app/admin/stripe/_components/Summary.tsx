'use client'

import { centsToUsd as usd, feeRate, type ReconReport } from '@/lib/stripe-reconcile-shared'

type T = (en: string, zh: string) => string

function Tile(props: { label: string; value: string; sub?: string; tone?: 'default' | 'amber' }) {
  return (
    <div className={`rounded-xl border border-lantern-line p-4 ${props.tone === 'amber' ? 'bg-amber-50 border-amber-300' : 'bg-white'}`}>
      <div className="text-xs text-lantern-ink-soft">{props.label}</div>
      <div className="text-2xl font-bold text-lantern-ink tabular-nums mt-1">{props.value}</div>
      {props.sub && <div className="text-xs text-lantern-ink-soft mt-1">{props.sub}</div>}
    </div>
  )
}

export function SummaryTiles({ t, r }: { t: T; r: ReconReport }) {
  const p = r.payments
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <Tile label={t('Charged (gross)', '收款总额')} value={usd(p.grossCents)} sub={t(`${p.count} payments`, `${p.count} 笔`)} />
      <Tile label={t('Stripe fees', 'Stripe 手续费')} value={usd(p.feeCents)} sub={t(`effective rate ${feeRate(p)}`, `实际费率 ${feeRate(p)}`)} />
      <Tile label={t('Net to MMR', '实收净额')} value={usd(p.netCents + r.refunds.netCents)}
        sub={r.refunds.count ? t(`after ${r.refunds.count} refunds ${usd(r.refunds.netCents)}`, `已扣 ${r.refunds.count} 笔退款 ${usd(r.refunds.netCents)}`)
                             : t('no refunds', '无退款')} />
      <Tile tone={r.issueCount ? 'amber' : 'default'} label={t('Needs attention', '需核对')} value={`${r.issueCount}`}
        sub={r.issueCount ? t('see below', '见下方') : t('everything matches', '全部匹配')} />
    </div>
  )
}

export function CategoryTable({ t, r }: { t: T; r: ReconReport }) {
  const label: Record<string, string> = {
    'Membership': t('Membership', '个人会费'), 'Family membership': t('Family membership', '家庭会费'),
    'Gala ticket': t('Gala tickets', '年会门票'), 'Donation': t('Donations', '捐款'), 'Other': t('Unbooked / other', '未入账 / 其他'),
  }
  return (
    <section className="rounded-2xl border border-lantern-line bg-white p-5 overflow-x-auto">
      <h3 className="font-semibold text-lantern-ink mb-1">{t('Fees by category', '按类别统计手续费')}</h3>
      <p className="text-xs text-lantern-ink-soft mb-3">
        {t('A gala charge that includes an extra contribution is split between Gala tickets and Donations; its fee is shared in proportion.',
           '含额外捐款的年会付款拆分为门票和捐款，手续费按金额比例分摊。')}
      </p>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-xs text-lantern-ink-soft text-left">
          <tr><th className="py-1">{t('Category', '类别')}</th><th className="text-right">{t('Lines', '笔数')}</th>
            <th className="text-right">{t('Gross', '金额')}</th><th className="text-right">{t('Fee', '手续费')}</th>
            <th className="text-right">{t('Net', '净额')}</th><th className="text-right">{t('Rate', '费率')}</th></tr>
        </thead>
        <tbody>
          {r.byCategory.map(c => (
            <tr key={c.category} className="border-t border-lantern-line">
              <td className="py-1.5">{label[c.category]}</td><td className="text-right">{c.count}</td>
              <td className="text-right">{usd(c.grossCents)}</td><td className="text-right">{usd(c.feeCents)}</td>
              <td className="text-right">{usd(c.netCents)}</td><td className="text-right">{feeRate(c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.otherByType.length > 0 && (
        <p className="text-xs text-lantern-ink-soft mt-3">
          {t('Other Stripe activity (not payments): ', '其他 Stripe 账户变动（非收款）：')}
          {r.otherByType.map(o => `${o.type} ×${o.count} ${usd(o.amountCents)}`).join(' · ')}
        </p>
      )}
    </section>
  )
}
