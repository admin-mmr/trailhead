import { ExternalLink } from 'lucide-react'
import type { Lang } from '@/lib/i18n/translations'
import { parseYouTubeUrl, youTubeEmbedUrl, formatStart } from '@/lib/youtube'
import { bi, say } from '../_components/copy'

/**
 * Inline YouTube player. It shows YouTube's own cover image and play button
 * and never autoplays. One tap plays it, which a custom click-to-load cover
 * can't offer without autoplay. loading="lazy" means players below the fold
 * aren't fetched until the member scrolls near them.
 */
export default function YouTubeEmbed({ url, title, lang }: { url: string; title: string; lang: Lang }) {
  const video = parseYouTubeUrl(url)

  // Unrecognised URL — fall back to a plain link rather than rendering nothing.
  if (!video) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand-crimson underline">
        {say(lang, bi('Watch demo', '观看示范'))}
      </a>
    )
  }

  const box = video.isShort
    ? 'aspect-[9/16] w-full max-w-[240px]'
    : 'aspect-video w-full'
  const startLabel = video.start > 0 ? formatStart(video.start) : null

  return (
    <div>
      <div className={`relative overflow-hidden rounded-xl bg-black ${box}`}>
        <iframe
          src={youTubeEmbedUrl(video)}
          title={title}
          loading="lazy"
          className="absolute inset-0 h-full w-full"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-lantern-ink-soft">
        {startLabel && (
          <span>{say(lang, bi(`Starts at ${startLabel}`, `从 ${startLabel} 开始`))}</span>
        )}
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-brand-crimson">
          {say(lang, bi('Open on YouTube', '在 YouTube 打开'))}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  )
}
