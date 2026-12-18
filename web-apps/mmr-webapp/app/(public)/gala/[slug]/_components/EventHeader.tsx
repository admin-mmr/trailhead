'use client'

import { CalendarDays, Images, MapPin, PartyPopper } from 'lucide-react'
import { GALA_LOW_SEATS, type GalaEventPublic } from '@/lib/gala-shared'
import { formatEventDate, formatNY, formatTimeRange, mapsUrl } from '@/lib/gala-time'
import { money } from './fields'

/**
 * Title, when/where, prices and the deadline. The seat count is shown only
 * when seats are running low: a big number makes people put off registering
 * (tester feedback 12-01).
 */
export function EventHeader(props: { ev: GalaEventPublic; lang: string; t: (en: string, zh: string) => string }) {
  const { ev, lang, t } = props
  const title = lang === 'zh' && ev.titleZh ? ev.titleZh : ev.titleEn
  const time = formatTimeRange(ev.startTime, ev.endTime, lang)
  const map = mapsUrl(ev.venueName, ev.venueAddress)
  const lowSeats = ev.registrationOpen && ev.seatsLeft > 0 && ev.seatsLeft <= GALA_LOW_SEATS

  return (
    <header className="text-center mb-8">
      <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl mb-4 bg-brand-crimson shadow-lg shadow-brand-crimson/30">
        <PartyPopper className="h-7 w-7 text-white" />
      </div>
      <h1 className="font-lantern text-3xl font-bold tracking-tight text-lantern-ink">{title}</h1>

      <div className="mt-4 space-y-1.5 text-lantern-ink">
        <p className="flex items-center justify-center gap-2">
          <CalendarDays className="h-4 w-4 shrink-0 text-brand-crimson" />
          <span>{formatEventDate(ev.eventDate, lang)}{time && ` · ${time}`}</span>
        </p>
        {ev.venueName && (
          <p className="flex items-center justify-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-brand-crimson" />
            <span>
              <strong>{ev.venueName}</strong>
              {ev.venueAddress && <> · {map
                ? <a href={map} target="_blank" rel="noopener noreferrer" className="underline">{ev.venueAddress}</a>
                : ev.venueAddress}</>}
            </span>
          </p>
        )}
        {ev.highlightsUrl && (
          <p className="flex items-center justify-center gap-2">
            <Images className="h-4 w-4 shrink-0 text-brand-crimson" />
            <a href={ev.highlightsUrl} target="_blank" rel="noopener noreferrer" className="underline">
              {t('Photos from last year’s gala', '去年年会精彩照片')}
            </a>
          </p>
        )}
      </div>

      <p className="mt-3 text-lantern-ink-soft">
        {t('Member', '会员')} {money(ev.memberPrice)} / {t('Non-member', '非会员')} {money(ev.nonmemberPrice)}
        {' · '}{t('Age 5–17', '5–17岁')} {money(ev.youthPrice)}
        {' · '}{t('Under 5 free, no registration needed', '5岁以下免费，无需报名')}
      </p>
      <p className="mt-1 text-sm text-lantern-ink-soft">
        {ev.registrationOpen
          ? t(`Register by ${formatNY(ev.closesAt, 'en')} (New York)`, `报名截止 ${formatNY(ev.closesAt, 'zh')}（纽约时间）`)
          : t('Registration is closed.', '报名已截止。')}
        {lowSeats && (
          <strong className="text-brand-crimson">
            {t(` · Only ${ev.seatsLeft} seats left`, ` · 仅剩 ${ev.seatsLeft} 个名额`)}
          </strong>
        )}
      </p>
    </header>
  )
}
