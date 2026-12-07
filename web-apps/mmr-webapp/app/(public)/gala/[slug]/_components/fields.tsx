'use client'

// Small shared form pieces for the gala page.

export const inputCls =
  'w-full px-3 py-2.5 border border-lantern-line rounded-xl bg-white text-lantern-ink ' +
  'focus:outline-none focus:ring-2 focus:ring-brand-crimson'

export function Field(props: {
  label: string
  required?: boolean
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-lantern-ink mb-1">
        {props.label} {props.required && <span className="text-red-500">*</span>}
      </span>
      {props.children}
      {props.hint && <span className="block text-xs text-lantern-ink-soft mt-1">{props.hint}</span>}
    </label>
  )
}

export function Card(props: { title?: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl shadow-sm border border-lantern-line p-5 sm:p-6">
      {props.title && <h2 className="text-lg font-semibold text-lantern-ink mb-4">{props.title}</h2>}
      {props.children}
    </section>
  )
}

export const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`

/** "Forgot your member ID?" → the public lookup page, in a new tab so the form keeps its state. */
export function LookupLink({ t }: { t: (en: string, zh: string) => string }) {
  return (
    <a href="/member-lookup" target="_blank" rel="noopener"
      className="inline-block mt-1 text-xs text-brand-crimson underline">
      {t('Don’t know your member ID? Look it up', '不知道会员号？点此查询')}
    </a>
  )
}
