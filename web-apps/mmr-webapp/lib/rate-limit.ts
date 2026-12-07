// ============================================================
// lib/rate-limit.ts — tiny fixed-window limiter for public, login-free forms.
//
// ⚠️ In-memory, so per server instance: it slows down a casual script, it is
// not a hard guarantee. Anything that must hold across instances (one email
// per member per N minutes) is enforced in the DB instead.
// ============================================================

const buckets = new Map<string, { start: number; count: number }>()

/** true when `key` is still under `max` hits inside the current `windowMs`. */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const b = buckets.get(key)
  if (!b || now - b.start >= windowMs) {
    buckets.set(key, { start: now, count: 1 })
    if (buckets.size > 5000) prune(now, windowMs)
    return true
  }
  b.count += 1
  return b.count <= max
}

function prune(now: number, windowMs: number) {
  buckets.forEach((b, k) => { if (now - b.start >= windowMs) buckets.delete(k) })
}

/** First hop of x-forwarded-for (SWA sets it); '' when absent. */
export function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() ?? ''
}

/** Test hook. */
export function resetRateLimits() { buckets.clear() }
