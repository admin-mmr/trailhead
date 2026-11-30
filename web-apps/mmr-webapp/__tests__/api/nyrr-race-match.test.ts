/**
 * Contract tests for /api/members/me/nyrr-match (+ /confirm).
 * The member always comes from the session; the confirm step re-checks the
 * posted runnerId (mocked here — exercised for real in db-nyrr-race-match.test).
 */

jest.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: jest.fn((body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body })),
  },
}))
jest.mock('@/lib/auth/session', () => ({
  requireActiveMember: jest.fn(),
  requireSession: jest.fn(),
  getSession: jest.fn(),
}))
jest.mock('@/lib/db/members', () => ({ getMemberById: jest.fn(), updateMemberProfile: jest.fn() }))
jest.mock('@/lib/db/nyrr-results', () => ({
  ...jest.requireActual('@/lib/db/nyrr-results'),
  findRunnerCandidates: jest.fn(),
}))
jest.mock('@/lib/db/nyrr-race-match', () => ({
  ...jest.requireActual('@/lib/db/nyrr-race-match'),
  listMatchableEvents: jest.fn(),
  findRunnerInEvent: jest.fn(),
  linkRunnerFromEvent: jest.fn(),
}))

import { GET as getEvents, POST as postLookup } from '@/app/api/members/me/nyrr-match/route'
import { POST as postConfirm } from '@/app/api/members/me/nyrr-match/confirm/route'
import { requireActiveMember } from '@/lib/auth/session'
import { getMemberById, updateMemberProfile } from '@/lib/db/members'
import { findRunnerCandidates } from '@/lib/db/nyrr-results'
import { findRunnerInEvent, linkRunnerFromEvent, listMatchableEvents } from '@/lib/db/nyrr-race-match'

type Res = { status: number; body: any }
const events = getEvents as unknown as () => Promise<Res>
const lookup = postLookup as unknown as (req: unknown) => Promise<Res>
const confirm = postConfirm as unknown as (req: unknown) => Promise<Res>
const req = (body: unknown) => ({ json: () => Promise.resolve(body) }) as any

const match = {
  id: 900, eventId: 87, eventName: 'Brooklyn Half', eventDate: '2026-05-16', eventUrl: null,
  distance: null, bibNumber: '1234', finishTime: '1:45:00', pace: null, overallPlace: null,
  genderPlace: null, ageGradePercent: null, age: 36, matchMethod: 'manual',
  runnerName: 'Yi Wan', eventYear: 2026,
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(requireActiveMember as jest.Mock).mockResolvedValue({ memberId: 'A0042', status: 'active' })
  ;(getMemberById as jest.Mock).mockResolvedValue({ memberId: 'A0042', yearBorn: null, gender: 'Male' })
  ;(findRunnerCandidates as jest.Mock).mockResolvedValue([])
})

describe('GET /api/members/me/nyrr-match', () => {
  it('returns the race list', async () => {
    ;(listMatchableEvents as jest.Mock).mockResolvedValue([{ id: 87 }])
    const res = await events()
    expect(res.body).toEqual({ ok: true, data: { events: [{ id: 87 }] } })
  })
})

describe('POST /api/members/me/nyrr-match', () => {
  it('looks up the SESSION member and returns the outcome', async () => {
    ;(findRunnerInEvent as jest.Mock).mockResolvedValue({ status: 'not_found' })
    const res = await lookup(req({ eventId: 87, bib: '1234', memberId: 'A0099' }))
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ status: 'not_found' })
    expect(findRunnerInEvent).toHaveBeenCalledWith('A0042', { eventId: 87, bib: '1234' })
  })

  it('400s without a bib or name+age', async () => {
    const res = await lookup(req({ eventId: 87, name: 'Yi Wan' }))
    expect(res.status).toBe(400)
    expect(findRunnerInEvent).not.toHaveBeenCalled()
  })
})

describe('POST /api/members/me/nyrr-match/confirm', () => {
  const body = { runnerId: 900, query: { eventId: 87, bib: '1234' } }

  it('links, saves the NYRR name + implied birth year, and offers other races', async () => {
    ;(linkRunnerFromEvent as jest.Mock).mockResolvedValue(match)
    ;(findRunnerCandidates as jest.Mock).mockResolvedValue([{ ...match }, { ...match, id: 950 }])
    const res = await confirm(req(body))

    expect(res.status).toBe(200)
    expect(linkRunnerFromEvent).toHaveBeenCalledWith('A0042', body.query, 900)
    expect(updateMemberProfile).toHaveBeenCalledWith('A0042', { nyrrRunnerName: 'Yi Wan', yearBorn: 1990 })
    expect(findRunnerCandidates).toHaveBeenCalledWith('A0042',
      { nyrrRunnerName: 'Yi Wan', yearBorn: 1990, memberGender: 'Male' })
    expect(res.body.data.candidates.map((c: { id: number }) => c.id)).toEqual([950])
  })

  it('never overwrites a birth year the member already has', async () => {
    ;(getMemberById as jest.Mock).mockResolvedValue({ memberId: 'A0042', yearBorn: 1989, gender: null })
    ;(linkRunnerFromEvent as jest.Mock).mockResolvedValue(match)
    await confirm(req(body))
    expect(updateMemberProfile).toHaveBeenCalledWith('A0042', { nyrrRunnerName: 'Yi Wan' })
    expect((findRunnerCandidates as jest.Mock).mock.calls[0][1].yearBorn).toBe(1989)
  })

  it('skips the other-races search when no birth year can be derived', async () => {
    ;(linkRunnerFromEvent as jest.Mock).mockResolvedValue({ ...match, age: 0 })
    const res = await confirm(req(body))
    expect(findRunnerCandidates).not.toHaveBeenCalled()
    expect(res.body.data.candidates).toEqual([])
  })

  it('409s and saves nothing when the re-check fails', async () => {
    ;(linkRunnerFromEvent as jest.Mock).mockResolvedValue(null)
    const res = await confirm(req(body))
    expect(res.status).toBe(409)
    expect(updateMemberProfile).not.toHaveBeenCalled()
  })

  it('400s on a malformed body', async () => {
    const res = await confirm(req({ runnerId: 'x', query: body.query }))
    expect(res.status).toBe(400)
    expect(linkRunnerFromEvent).not.toHaveBeenCalled()
  })
})
