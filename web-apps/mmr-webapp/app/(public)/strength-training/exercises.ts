import { bi, type Bi } from '../_components/copy'

/**
 * Runner strength routine — single-leg focused.
 *
 * Content comes from a member's WeChat post (Chinese original); the English is
 * a translation. Copy lives here rather than in lib/i18n/translations.ts for the
 * same reason as the home page: it is page-specific and edited as a unit.
 */
export interface Exercise {
  name: Bi
  /** Prescription, e.g. "3 × 8–12 per side". */
  dose?: Bi
  /** Equipment, form cues, tempo. */
  notes?: Bi
  progress?: Bi
  alternative?: Bi
  video?: string
}

export const INTRO: Bi[] = [
  bi(
    'Strength training for runners is a bit different from ordinary lifting. The emphasis is on single-leg work, because running is a single-leg sport.',
    '跑步的力量训练和普通撸铁有点不同，着重点是单腿练习，因为跑步是单腿运动。',
  ),
  bi(
    'Single-leg exercises have a bonus: they need roughly half the weight of their two-leg versions, which takes load off your lower back.',
    '单腿练习也有额外的优势，需要的重量比双腿低一半，有助于减低腰部的负荷。',
  ),
  bi(
    'This set was put together with help from AI analysis and covers the main glute and leg muscles used in running. Use it as a reference — and experienced lifters, your tips are very welcome!',
    '借助 AI 分析收集了下面这一套动作，基本覆盖了跑步用到的主要臀腿肌肉，大家可以参考一下，更欢迎撸铁高手们多多指教。',
  ),
]

const PER_SIDE_8_12 = bi('3 × 8–12 per side', '3 组 × 每侧 8–12 次')
const DB_MINIBAND = bi(
  'Optional: dumbbells, mini band above the knees',
  '可选：哑铃、膝盖上方套迷你弹力带',
)
const BACKPACK = bi('Put weight in a backpack', '背包里加负重')

export const CORE_EXERCISES: Exercise[] = [
  {
    name: bi('Bulgarian Dumbbell Split Squat', '保加利亚哑铃分腿蹲'),
    dose: PER_SIDE_8_12,
    notes: DB_MINIBAND,
    video: 'https://www.youtube.com/watch?v=VPhhE6bBzZE',
  },
  {
    name: bi('B-Stance Dumbbell RDL', 'B 字站姿哑铃罗马尼亚硬拉'),
    dose: PER_SIDE_8_12,
    notes: DB_MINIBAND,
    alternative: bi(
      'Single-Leg Deadlift — more balance demand, less weight',
      '单腿硬拉 —— 对平衡要求更高，负重更轻',
    ),
    video: 'https://www.youtube.com/watch?v=hu0maV4nzwo',
  },
  {
    name: bi('Side Plank with Leg Lift', '侧平板支撑抬腿'),
    dose: bi('5 × 10 sec per side', '5 组 × 每侧 10 秒'),
    video: 'https://www.youtube.com/watch?v=HVp9ku40t2w&t=313s',
  },
  {
    name: bi('Elevated Psoas March', '垫高髂腰肌踏步'),
    dose: PER_SIDE_8_12,
    video: 'https://www.youtube.com/watch?v=zdGjwa-WMvo&t=128s',
  },
  {
    name: bi('Single-Leg Calf Raise', '单腿提踵'),
    dose: bi('3 × 10–12 per side', '3 组 × 每侧 10–12 次'),
    notes: bi(
      'Pause 1 s at the top, lower slowly over 3 s',
      '顶端停 1 秒，3 秒慢慢下放',
    ),
    progress: BACKPACK,
    video: 'https://www.youtube.com/watch?v=zdGjwa-WMvo&t=306s',
  },
  {
    name: bi('Single-Leg Soleus Raise', '单腿比目鱼肌提踵（屈膝）'),
    dose: bi('3 × 10–12 per side', '3 组 × 每侧 10–12 次'),
    notes: bi(
      'Knee bent more than 30°. Pause 1 s at the top, lower slowly over 3 s',
      '膝盖弯曲大于 30°。顶端停 1 秒，3 秒慢慢下放',
    ),
    progress: BACKPACK,
    video: 'https://www.youtube.com/watch?v=y6SeNMF1Pp0&t=337s',
  },
  {
    name: bi('Short Foot', '短足练习'),
    dose: bi('10 × 5–10 sec', '10 次 × 5–10 秒'),
    video: 'https://www.youtube.com/watch?v=XTfhKUZWd0E&t=9s',
  },
]

export const OPTIONAL_EXERCISES: Exercise[] = [
  {
    name: bi('Tibialis Raise', '胫骨前肌勾脚'),
    video: 'https://www.youtube.com/watch?v=l5Ier2t-8yA&t=393s',
  },
  {
    name: bi('Copenhagen Plank', '哥本哈根平板支撑'),
    video: 'https://www.youtube.com/shorts/5paDavNMjGM',
  },
  {
    name: bi('Single-Leg Hip Thrust', '单腿臀推'),
    notes: bi('For glute max + glute med', '练臀大肌 + 臀中肌'),
  },
]

/** "&t=313s" → "5:13", so the button can say where the clip starts. */
export function videoStart(url: string): string | null {
  const m = /[?&]t=(\d+)s?\b/.exec(url)
  if (!m) return null
  const s = Number(m[1])
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
