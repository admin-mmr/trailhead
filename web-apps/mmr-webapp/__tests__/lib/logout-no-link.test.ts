/**
 * Guard: nothing may link to /api/auth/logout with an <a>/<Link> href — Next.js
 * prefetches links, and a prefetched logout signs the member out (12-01).
 * Use <LogoutButton> (a form POST) instead.
 */
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

it('no href points at /api/auth/logout', () => {
  const root = join(__dirname, '..', '..')
  const offenders = ['app', 'components', 'lib']
    .flatMap(d => walk(join(root, d)))
    .filter(f => /href=\{?["'`]\/api\/auth\/logout/.test(readFileSync(f, 'utf8')))
  expect(offenders).toEqual([])
})
