'use client'

// ============================================================
// /strength-training — single-leg strength routine for runners
// (public, no auth; bilingual via the site language toggle)
// ============================================================

import { PlayCircle, Dumbbell, TrendingUp, Repeat } from 'lucide-react'
import { useLang } from '@/lib/i18n/context'
import type { Lang } from '@/lib/i18n/translations'
import { bi, say } from '../_components/copy'
import {
  INTRO,
  CORE_EXERCISES,
  OPTIONAL_EXERCISES,
  videoStart,
  type Exercise,
} from './exercises'

function VideoLink({ url, lang }: { url: string; lang: Lang }) {
  const start = videoStart(url)
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 rounded-full bg-brand-crimson px-3.5 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-brand-crimson-dark"
    >
      <PlayCircle className="h-4 w-4" aria-hidden="true" />
      {say(lang, bi('Watch demo', '观看示范'))}
      {start && (
        <span className="font-normal opacity-80">
          {say(lang, bi(`from ${start}`, `从 ${start} 开始`))}
        </span>
      )}
    </a>
  )
}

function Detail({ icon: Icon, label, text }: { icon: typeof Dumbbell; label: string; text: string }) {
  return (
    <li className="flex gap-2 text-sm text-lantern-ink-soft">
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-lantern-gold" aria-hidden="true" />
      <span>
        <span className="font-semibold text-lantern-ink">{label}</span> {text}
      </span>
    </li>
  )
}

function ExerciseCard({ ex, index, lang }: { ex: Exercise; index?: number; lang: Lang }) {
  // Show the other language's name underneath, so a member can match the
  // English video title to the Chinese name (and vice versa).
  const other: Lang = lang === 'zh' ? 'en' : 'zh'
  return (
    <li className="rounded-2xl border border-lantern-line bg-lantern-surface p-5 shadow-sm">
      <div className="flex items-start gap-4">
        {index !== undefined && (
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-lantern-gold-tint font-lantern font-bold text-lantern-gold">
            {index + 1}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="font-lantern text-lg font-bold text-lantern-ink">{ex.name[lang]}</h3>
          <p className="text-sm text-lantern-ink-soft">{ex.name[other]}</p>

          {ex.dose && (
            <p className="mt-2 inline-block rounded-md bg-lantern-blush-2 px-2.5 py-1 text-sm font-semibold text-lantern-ink">
              {say(lang, ex.dose)}
            </p>
          )}

          {(ex.notes || ex.progress || ex.alternative) && (
            <ul className="mt-3 space-y-1.5">
              {ex.notes && (
                <Detail icon={Dumbbell} label={say(lang, bi('Notes:', '要点：'))} text={say(lang, ex.notes)} />
              )}
              {ex.progress && (
                <Detail icon={TrendingUp} label={say(lang, bi('Progress:', '进阶：'))} text={say(lang, ex.progress)} />
              )}
              {ex.alternative && (
                <Detail icon={Repeat} label={say(lang, bi('Alternative:', '替代：'))} text={say(lang, ex.alternative)} />
              )}
            </ul>
          )}

          {ex.video && (
            <div className="mt-4">
              <VideoLink url={ex.video} lang={lang} />
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

export default function StrengthTrainingPage() {
  const { lang } = useLang()

  return (
    <div className="bg-gradient-to-b from-lantern-blush to-lantern-blush-2">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
        <header className="mb-10 text-center">
          <div className="mb-3 text-5xl" aria-hidden="true">🏋️</div>
          <h1 className="font-lantern text-3xl font-extrabold tracking-tight text-lantern-ink sm:text-4xl">
            {say(lang, bi('Strength Training for Runners', '跑者力量训练'))}
          </h1>
          <p className="mt-2 font-lantern text-sm font-semibold tracking-wide text-lantern-gold">
            {say(lang, bi('Glutes & legs · single-leg focused', '臀腿力量 · 以单腿练习为主'))}
          </p>
        </header>

        <section className="mb-10 space-y-3 rounded-2xl border border-lantern-line bg-lantern-surface p-6 leading-relaxed text-lantern-ink">
          {INTRO.map((p, i) => (
            <p key={i}>{say(lang, p)}</p>
          ))}
        </section>

        <section className="mb-12">
          <h2 className="mb-4 font-lantern text-2xl font-bold text-lantern-ink">
            {say(lang, bi('The routine', '训练动作'))}
          </h2>
          <ol className="space-y-4">
            {CORE_EXERCISES.map((ex, i) => (
              <ExerciseCard key={ex.name.en} ex={ex} index={i} lang={lang} />
            ))}
          </ol>
        </section>

        <section className="mb-12">
          <h2 className="mb-4 font-lantern text-2xl font-bold text-lantern-ink">
            {say(lang, bi('Optional extras', '可选动作'))}
          </h2>
          <ul className="space-y-4">
            {OPTIONAL_EXERCISES.map(ex => (
              <ExerciseCard key={ex.name.en} ex={ex} lang={lang} />
            ))}
          </ul>
        </section>

        <p className="text-center text-xs leading-relaxed text-lantern-ink-soft">
          {say(
            lang,
            bi(
              'Shared by club members for reference — not medical advice. Start light, focus on form, and stop if anything hurts.',
              '跑团成员分享，仅供参考，不构成医疗建议。从轻重量开始，注重动作质量，如有疼痛请停止。',
            ),
          )}
        </p>
      </div>
    </div>
  )
}
