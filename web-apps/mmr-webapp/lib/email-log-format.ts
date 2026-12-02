/**
 * notification_log.created_at is a DATETIME written by an Azure MySQL session
 * whose time zone is +00:00 (verified 12-02), i.e. UTC. Show it in club time.
 */
export function utcToNewYork(utc: string): string {
  const d = new Date(utc.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return utc
  return d.toLocaleString('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  })
}
