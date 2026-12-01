// ─────────────────────────────────────────────────────────────────────────────
// /portal/marathons — Boston-qualifier guide + tri-state marathon list.
// Static reference content (lib/marathons.ts); no API, no DB.
// ─────────────────────────────────────────────────────────────────────────────

import MarathonsClient from './MarathonsClient'

export const metadata = {
  title: 'Boston Qualifiers | MMR Member Portal',
}

export default function MarathonsPage() {
  return <MarathonsClient />
}
