// ============================================================
// lib/gala-time.ts — New York ⇄ UTC for gala close times (client-safe)
//
// The DB stores close times as UTC DATETIME. Admins think in New York time,
// and the page shows New York time, so every conversion goes through here.
// No date library: Intl gives the New York offset for any instant, which
// handles EST/EDT switches correctly.
// ============================================================

const NY = 'America/New_York'

/** Offset of New York from UTC at `instant`, in minutes (e.g. -300 for EST). */
function nyOffsetMinutes(instant: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: NY, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(instant)
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return Math.round((asUtc - instant.getTime()) / 60000)
}

/**
 * 'YYYY-MM-DDTHH:mm' (a datetime-local value, meaning New York wall time)
 * → UTC ISO string. Returns null for malformed input.
 */
export function nyLocalToUtcIso(local: string): string | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!m) return null
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0))
  // First guess with the offset at that wall time, then correct once — enough
  // to land on the right side of a DST switch.
  let utc = wall - nyOffsetMinutes(new Date(wall)) * 60000
  utc = wall - nyOffsetMinutes(new Date(utc)) * 60000
  const d = new Date(utc)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** UTC ISO → 'YYYY-MM-DDTHH:mm' in New York, for a datetime-local input. */
export function utcIsoToNyLocal(iso: string): string {
  const d = new Date(iso)
  const shifted = new Date(d.getTime() + nyOffsetMinutes(d) * 60000)
  return shifted.toISOString().slice(0, 16)
}

/** Human display in New York time, e.g. "Jan 15, 2027, 11:59 PM" / "2027年1月15日 23:59". */
export function formatNY(iso: string | null | undefined, lang: string = 'en'): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
    timeZone: NY, dateStyle: 'medium', timeStyle: 'short',
  }).format(d)
}

/** JS ISO (…Z) → 'YYYY-MM-DD HH:MM:SS' for a UTC DATETIME column. */
export function isoToMysqlUtc(iso: string): string {
  return new Date(iso).toISOString().slice(0, 19).replace('T', ' ')
}
