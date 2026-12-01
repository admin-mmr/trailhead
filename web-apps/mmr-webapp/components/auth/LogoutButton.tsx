import type { ReactNode } from 'react'

/**
 * Sign-out control. A real form POST, never a <Link>: Next.js prefetches links
 * in the viewport, and a prefetched GET logout deleted the session seconds
 * after every sign-in (12-01). Browsers never prefetch or preview a POST.
 * Works without JavaScript too.
 */
export function LogoutButton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <form method="post" action="/api/auth/logout" className="inline">
      <button type="submit" className={className}>
        {children}
      </button>
    </form>
  )
}
