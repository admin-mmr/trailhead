'use client'

import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import { formatLocaleDate } from '@/lib/date'
import { nextExpiration, toCivilDate, todayInNY, daysBetween, type CivilDate } from '@/lib/membership/expiration'
import type { Member } from '@/types'

/** Expirations further out than this are lifetime memberships (2126-03-31) — nothing to renew. */
const LIFETIME_THRESHOLD_DAYS = 365 * 20

/**
 * Lets an ACTIVE member pay before their expiration date. Without this the
 * only way into /join was the ≤30-day banner, because the navbar hides "Join"
 * for active members.
 *
 * Returns the previewed new expiration, or null when the card should not show.
 * The preview mirrors the SQL rule (fn_next_expiration) with 1 renewal year —
 * the payments trigger computes the real date at payment time.
 */
export function renewEarlyPreview(
  member: Pick<Member, 'status' | 'expiresAt'>,
  today: CivilDate = todayInNY(),
): CivilDate | null {
  if (member.status !== 'active') return null
  const current = toCivilDate(member.expiresAt)
  if (current && daysBetween(today, current) > LIFETIME_THRESHOLD_DAYS) return null
  return nextExpiration(current, today, 1)
}

export default function RenewEarlyCard({ member, lang }: { member: Member; lang: string }) {
  const preview = renewEarlyPreview(member)
  if (!preview) return null
  const locale = lang === 'zh' ? 'zh-CN' : 'en-US'
  const newDate = formatLocaleDate(preview, locale) || preview

  return (
    <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 bg-brand-orange/10 rounded-xl flex items-center justify-center flex-shrink-0">
          <RefreshCw className="h-6 w-6 text-brand-orange" />
        </div>
        <div>
          <p className="font-semibold text-gray-900">
            {lang === 'zh' ? '提前续费' : 'Renew early'}
          </p>
          <p className="text-gray-500 text-sm">
            {lang === 'zh'
              ? `现在续费不会损失任何天数，有效期将延至 ${newDate}。`
              : `Renewing now loses no days — your membership will run until ${newDate}.`}
          </p>
        </div>
      </div>
      <Link href="/join" className="btn-primary text-sm whitespace-nowrap self-start sm:self-auto">
        {lang === 'zh' ? '续费 →' : 'Renew membership →'}
      </Link>
    </div>
  )
}
