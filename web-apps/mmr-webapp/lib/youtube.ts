/**
 * YouTube URL helpers for inline embeds.
 *
 * Pure and client-safe (no server imports). Accepts the three URL shapes that
 * people actually paste: youtube.com/watch?v=, youtu.be/, youtube.com/shorts/.
 */

export interface YouTubeVideo {
  id: string
  /** Start offset in seconds (from `t=` / `start=`), 0 if none. */
  start: number
  /** Shorts are vertical — the player needs a 9:16 box. */
  isShort: boolean
}

// Video ids are 11 chars of [A-Za-z0-9_-]. Validating it means a malformed or
// hostile URL can never inject anything into the embed/thumbnail URLs below.
const ID_RE = /^[A-Za-z0-9_-]{11}$/
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'])

/** Parses "313", "313s", "5m13s", "1h2m3s" → seconds. */
function parseStart(raw: string | null): number {
  if (!raw) return 0
  if (/^\d+s?$/.test(raw)) return parseInt(raw, 10)
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw)
  if (!m || !m[0]) return 0
  return (Number(m[1] ?? 0) * 3600) + (Number(m[2] ?? 0) * 60) + Number(m[3] ?? 0)
}

export function parseYouTubeUrl(url: string): YouTubeVideo | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (!HOSTS.has(u.hostname)) return null

  let id: string | null = null
  let isShort = false
  if (u.hostname === 'youtu.be') {
    id = u.pathname.slice(1)
  } else if (u.pathname.startsWith('/shorts/')) {
    id = u.pathname.slice('/shorts/'.length)
    isShort = true
  } else if (u.pathname === '/watch') {
    id = u.searchParams.get('v')
  }
  if (!id || !ID_RE.test(id)) return null

  return { id, start: parseStart(u.searchParams.get('t') ?? u.searchParams.get('start')), isShort }
}

/**
 * Privacy-enhanced embed (youtube-nocookie.com sets no tracking cookies until
 * the viewer presses play). Deliberately no autoplay: the member presses play.
 */
export function youTubeEmbedUrl({ id, start }: YouTubeVideo): string {
  const q = new URLSearchParams({ rel: '0', playsinline: '1' })
  if (start > 0) q.set('start', String(start))
  return `https://www.youtube-nocookie.com/embed/${id}?${q}`
}

/** 313 → "5:13". */
export function formatStart(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
