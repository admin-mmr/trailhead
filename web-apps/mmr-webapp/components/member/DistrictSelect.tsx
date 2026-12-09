'use client'

import { DISTRICTS, isDistrict } from '@/lib/districts'

/**
 * District dropdown (fixed list from lib/districts.ts). A stored value that is
 * not on the list is still shown, so opening a form never silently blanks it —
 * but the API will ask the member to pick a listed district before saving.
 */
export default function DistrictSelect({
  value, onChange, lang, className,
}: {
  value: string
  onChange: (v: string) => void
  lang: 'en' | 'zh' | string
  className?: string
}) {
  const zh = lang === 'zh'
  return (
    <select className={className} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{zh ? '请选择' : 'Select…'}</option>
      {DISTRICTS.map(d => (
        <option key={d.value} value={d.value}>
          {zh ? `${d.zh} ${d.value}` : d.value}
        </option>
      ))}
      {value && !isDistrict(value) && <option value={value}>{value}</option>}
    </select>
  )
}
