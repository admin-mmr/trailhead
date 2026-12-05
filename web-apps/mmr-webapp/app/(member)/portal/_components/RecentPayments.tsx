'use client'

import Link from 'next/link'
import { formatLongDate } from '@/lib/date'
import type { MyPayment } from '@/lib/db/my-history'

const LABEL: Record<string, [string, string]> = {
  'Individual Membership': ['Individual membership', '个人会员'],
  'Family Membership':     ['Family membership', '家庭会员'],
  'Family Upgrade':        ['Family upgrade', '升级家庭会员'],
  'Donation':              ['Donation', '捐款'],
}

/** Dashboard: the three latest membership/donation payments + a link to the full history. */
export default function RecentPayments({ payments, lang }: { payments: MyPayment[]; lang: string }) {
  const zh = lang === 'zh'
  return (
    <div className="card p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-gray-900">{zh ? '付款记录' : 'Payment History'}</h3>
        <Link href="/portal/registrations" className="text-sm font-medium text-brand-orange hover:underline">
          {zh ? '全部报名与付款' : 'All registrations & payments'} →
        </Link>
      </div>
      {payments.length === 0 ? (
        <p className="text-sm text-gray-500">{zh ? '暂无付款记录。' : 'No payments yet.'}</p>
      ) : (
        <div className="space-y-3">
          {payments.slice(0, 3).map(p => {
            const [en, z] = LABEL[p.type] ?? [p.type, p.type]
            return (
              <div key={p.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                <div>
                  <p className="text-sm font-medium text-gray-900">{zh ? z : en}</p>
                  <p className="text-xs text-gray-400">{formatLongDate(p.date, zh ? 'zh-CN' : 'en-US') || p.date}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-gray-900">${p.amount.toFixed(2).replace(/\.00$/, '')}</p>
                  <span className="badge-active">{zh ? '已支付' : 'Paid'}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
