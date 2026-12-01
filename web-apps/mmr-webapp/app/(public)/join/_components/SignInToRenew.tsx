import Link from 'next/link'

// Shown to signed-out visitors on /join. Renewal reminder emails link here,
// and most members click them signed out, so without this they get the blank
// new-member form. Signing in pre-fills their record and (when complete)
// skips the Info step. `from` is re-validated by /auth/complete.
export const SIGN_IN_TO_RENEW_HREF = `/login?from=${encodeURIComponent('/join')}`

export function SignInToRenew({ lang }: { lang: string }) {
  return (
    <div className="mb-6 p-4 bg-lantern-gold-tint border border-lantern-gold-foil/40 rounded-2xl">
      <p className="text-sm font-semibold text-lantern-ink">
        {lang === 'zh' ? '老会员续费？' : 'Renewing your membership?'}{' '}
        <Link href={SIGN_IN_TO_RENEW_HREF} className="text-brand-crimson hover:underline">
          {lang === 'zh' ? '登录后自动填写您的资料 →' : 'Sign in and we’ll fill in your details →'}
        </Link>
      </p>
      <p className="text-xs text-lantern-ink-soft mt-1">
        {lang === 'zh'
          ? '还没有会员门户账号？直接填写下面的表格即可，使用您入会时的电子邮件，我们会找到您的会员记录。'
          : 'No portal login yet? Just fill in the form with the email you joined with — we’ll match it to your membership.'}
      </p>
    </div>
  )
}
