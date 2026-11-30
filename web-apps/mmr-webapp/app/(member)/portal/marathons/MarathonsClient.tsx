'use client'

import { ExternalLink } from 'lucide-react'
import { clsx } from 'clsx'
import { useLang } from '@/lib/i18n/context'
import { formatLongDate } from '@/lib/date'
import {
  BAA_QUALIFY_URL, BQ_STANDARDS, CHECKED_ON, FINDMYMARATHON_BQ_URL, MARATHONS,
  USATF_COURSE_SEARCH_URL, type BqStatus,
} from '@/lib/marathons'

const STATUS: Record<BqStatus, { en: string; zh: string; cls: string }> = {
  bq:        { en: 'Boston qualifier', zh: '波士顿资格赛', cls: 'bg-green-100 text-green-800' },
  certified: { en: 'Certified course', zh: '认证赛道',     cls: 'bg-blue-100 text-blue-800' },
  check:     { en: 'Verify course',    zh: '请核实赛道',   cls: 'bg-amber-100 text-amber-800' },
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
       className="inline-flex items-center gap-1 text-brand-orange font-medium hover:underline">
      {children}<ExternalLink className="w-3.5 h-3.5" aria-hidden />
    </a>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-5 mb-5">
      <h2 className="text-lg font-semibold text-lantern-ink mb-3">{title}</h2>
      {children}
    </section>
  )
}

export default function MarathonsClient() {
  const { lang } = useLang()
  const zh = lang === 'zh'
  const t = (en: string, cn: string) => (zh ? cn : en)

  return (
    <div className="max-w-4xl mx-auto">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-lantern-ink">
          {t('Qualifying for Boston', '波士顿马拉松资格')}
        </h1>
        <p className="text-gray-600 text-sm mt-1">
          {t('How Boston qualifying works, the current time standards, and nearby marathons to plan around.',
             '波士顿资格规则、最新达标时间，以及周边可报名的马拉松。')}
        </p>
      </header>

      <Card title={t('The short version', '要点')}>
        <ul className="list-disc pl-5 space-y-2 text-sm text-gray-700">
          <li>{t('There is no official list of qualifying races. The B.A.A. accepts a time from any full marathon on a course certified by USATF (or AIMS / the host country’s governing body).',
                 'B.A.A. 没有官方的“资格赛名单”。任何经 USATF（或 AIMS／所在国管理机构）认证赛道的全程马拉松成绩均可。')}</li>
          <li>{t('Your official net (chip) time counts. Virtual, indoor, treadmill and time-trial marathons don’t.',
                 '以官方净计时（芯片时间）为准。线上、室内、跑步机及计时赛马拉松不计。')}</li>
          <li>{t('The window for the 2028 Boston Marathon (Apr 17, 2028) opened Sept 19, 2026 — a race you run now can count.',
                 '2028年波士顿马拉松（2028年4月17日）的资格期已于2026年9月19日开始，现在跑的比赛即可计入。')}</li>
          <li>{t('Your age group is your age on Boston race day, not on the day you qualify.',
                 '年龄组以波士顿比赛当天的年龄计算，而非资格赛当天。')}</li>
          <li>{t('Hitting the standard doesn’t guarantee entry. For 2027 runners needed 5:17 under their standard to get in.',
                 '达标不等于一定能入选。2027年需比标准快 5分17秒 才能入选。')}</li>
        </ul>
      </Card>

      <Card title={t('Qualifying standards — 2027 & 2028 Boston', '达标时间 — 2027 及 2028 波士顿')}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b">
                <th className="py-2 pr-4 font-medium">{t('Age on race day', '比赛当天年龄')}</th>
                <th className="py-2 pr-4 font-medium">{t('Men', '男')}</th>
                <th className="py-2 font-medium">{t('Women & non-binary', '女及非二元')}</th>
              </tr>
            </thead>
            <tbody>
              {BQ_STANDARDS.map(r => (
                <tr key={r.age} className="border-b last:border-0">
                  <td className="py-1.5 pr-4">{r.age}</td>
                  <td className="py-1.5 pr-4 font-mono">{r.men}</td>
                  <td className="py-1.5 font-mono">{r.womenNb}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-500 mt-3">
          {t('Net-downhill courses: a 1,500–2,999 ft drop adds 5:00 to your time, 3,000–5,999 ft adds 10:00, and 6,000 ft or more doesn’t count.',
             '下坡赛道：落差 1,500–2,999 英尺加 5 分钟，3,000–5,999 英尺加 10 分钟，6,000 英尺及以上不计。')}
        </p>
      </Card>

      <Card title={t('Marathons near NYC', '纽约周边马拉松')}>
        <ul className="divide-y">
          {MARATHONS.map(m => {
            const s = STATUS[m.status]
            return (
              <li key={m.name} className="py-3 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-4">
                <div className="sm:w-48 flex-shrink-0 text-sm text-gray-600">
                  {zh ? m.whenZh : m.whenEn}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Ext href={m.url}>{m.name}</Ext>
                    <span className={clsx('text-xs px-2 py-0.5 rounded-full', s.cls)}>{zh ? s.zh : s.en}</span>
                  </div>
                  <p className="text-sm text-gray-600">{m.place}</p>
                  {(zh ? m.noteZh : m.noteEn) && (
                    <p className="text-xs text-gray-500 mt-0.5">{zh ? m.noteZh : m.noteEn}</p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
        <p className="text-xs text-gray-500 mt-3">
          {t('“Boston qualifier” = the race’s own site says so. “Certified course” = the race publishes a USATF certification number, which meets the B.A.A. rule. “Verify course” = we couldn’t confirm it — check the USATF search below before you train for it.',
             '“波士顿资格赛”＝赛事官网明确说明。“认证赛道”＝赛事公布了 USATF 认证编号，符合 B.A.A. 规则。“请核实赛道”＝我们无法确认，备赛前请先用下方 USATF 查询核实。')}
        </p>
      </Card>

      <Card title={t('Find more qualifiers', '查找更多资格赛')}>
        <ul className="space-y-3 text-sm text-gray-700">
          <li>
            <Ext href={FINDMYMARATHON_BQ_URL}>FindMyMarathon — {t('Boston qualifier calendar', '波士顿资格赛日历')}</Ext>
            <p className="text-gray-500">{t('Every upcoming qualifier, filterable by state, with each race’s past BQ rate.', '所有即将举行的资格赛，可按州筛选，并显示往年达标率。')}</p>
          </li>
          <li>
            <Ext href={USATF_COURSE_SEARCH_URL}>{t('USATF certified course search', 'USATF 认证赛道查询')}</Ext>
            <p className="text-gray-500">{t('The official check: search by state and “Marathon” to confirm a course is certified.', '官方核实途径：按州和“Marathon”搜索，确认赛道是否认证。')}</p>
          </li>
          <li>
            <Ext href={BAA_QUALIFY_URL}>{t('B.A.A. — how to qualify', 'B.A.A. 资格说明')}</Ext>
            <p className="text-gray-500">{t('The source for all rules on this page. Check it before registration — standards can change.', '本页规则均来自此处。报名前请再次确认，标准可能调整。')}</p>
          </li>
        </ul>
      </Card>

      <p className="text-xs text-gray-400 mb-8">
        {t('Last checked', '最后核实')}: {zh ? CHECKED_ON : formatLongDate(CHECKED_ON)}
        {t('. Dates and certifications come from each race’s website — confirm before you register.',
           '。日期与认证信息来自各赛事官网，报名前请再次确认。')}
      </p>
    </div>
  )
}
