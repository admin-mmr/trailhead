// Short navbar label for a registrable event ("Gala 2027" / "2027 年会").
// Client-safe: no server imports.

export function shortEventLabel(e: { titleEn: string; eventDate: string }, zh: boolean): string {
  const year = e.eventDate.slice(0, 4)
  if (/gala/i.test(e.titleEn)) return zh ? `${year} 年会报名` : `Gala ${year}`
  return zh ? '活动报名' : 'Register'
}
