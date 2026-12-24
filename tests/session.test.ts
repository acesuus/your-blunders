import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { positionAfter } from '../src/chess'

const onSearch = vi.hoisted(() => ({ run: () => {} }))
/** Thinks the side to move is always winning, so nearly every move played looks like a blunder. */
vi.mock('../src/engine', () => ({
  Engine: class {
    async evaluate(moves: string[]) {
      onSearch.run()
      return { score: { type: 'cp', value: 900 }, best: positionAfter(moves).moves({ verbose: true })[0]!.lan }
    }
  },
}))

it('saves only finished games when stopped, and finishes the rest when continued', async () => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) })
  vi.stubGlobal('document', { visibilityState: 'hidden', addEventListener() {}, removeEventListener() {} })
  // Fewer than a page of games, so nothing older is asked for.
  const lines = readFileSync('tests/fixtures/lichess-games.ndjson', 'utf8').trim().split('\n').slice(0, 9)
  vi.stubGlobal('fetch', async () => new Response(lines.join('\n')))
  const { analyzeChosen, resumeAnalysis, session, startImport, stop } = await import('../src/session')
  const { allGames, allPuzzles } = await import('../src/db')
  const idle = () => vi.waitFor(() => expect(session.phase).toBe('idle'), 20_000)

  const listed = () => vi.waitFor(() => expect([session.phase, session.list?.checking]).toEqual(['idle', false]), 20_000)
  startImport('lichess', 'thibault')
  await listed()
  expect(session.notice).toBeNull()
  const [first, second] = session.list!.games.map((g) => g.id)
  onSearch.run = () => void (session.game === 2 && session.move > 3 && stop())
  analyzeChosen(new Set([first!, second!]))
  await idle()
  expect(session.found).toBeGreaterThan((await allPuzzles()).length)
  expect(Object.fromEntries((await allGames()).map((g) => [g.id, g.status]))).toEqual({ [first!]: 'done', [second!]: 'pending' })
  expect(new Set((await allPuzzles()).map((p) => p.gameId))).toEqual(new Set([first]))

  onSearch.run = () => {}
  resumeAnalysis()
  await vi.waitFor(() => expect(session.phase).toBe('analyzing'))
  await idle()
  expect((await allGames()).every((g) => g.status === 'done')).toBe(true)
  expect(new Set((await allPuzzles()).map((p) => p.gameId))).toEqual(new Set([first, second]))
}, 30_000)

it('opens the saved list before asking for new games, keeps it offline, and forgets it with the account', async () => {
  const lines = readFileSync('tests/fixtures/lichess-games.ndjson', 'utf8').trim().split('\n')
  const { closeList, loadOlder, session, startImport } = await import('../src/session')
  const { deleteAccount } = await import('../src/db')
  const { loadList } = await import('../src/lists')
  await deleteAccount('lichess', 'thibault')
  let answer = async () => new Response(lines.slice(1).join('\n'))
  vi.stubGlobal('fetch', () => answer())
  const listed = () => vi.waitFor(() => expect([session.phase, session.list?.checking]).toEqual(['idle', false]), 5000)
  startImport('lichess', 'thibault')
  await listed()
  const before = session.list!.games.map((g) => g.id)
  await closeList()

  // One new game. The saved ones are there while the site is still answering.
  let send = () => {}
  answer = () => new Promise((r) => (send = () => r(new Response(lines.join('\n')))))
  startImport('lichess', 'Thibault')
  await vi.waitFor(() => expect(session.list?.checking).toBe(true))
  expect(session.list!.games.map((g) => g.id)).toEqual(before)
  await vi.waitFor(() => (send(), expect(session.phase).toBe('idle')))
  expect(session.list!.games).toHaveLength(before.length + 1)
  expect(session.list!.games.slice(1).map((g) => g.id)).toEqual(before)
  await closeList()

  answer = async () => { throw new TypeError('Failed to fetch') }
  startImport('lichess', 'thibault')
  await vi.waitFor(() => expect(session.notice?.kind).toBe('error'))
  expect(session.list).toMatchObject({ checking: true, more: false })
  expect(session.list!.games).toHaveLength(before.length + 1)

  // Older games join the end, and the search goes on until one of them matches.
  answer = async () => new Response('')
  loadOlder(() => false)
  await listed()
  expect(session.list!.games).toHaveLength(before.length + 1)
  await closeList()
  await deleteAccount('lichess', 'THIBAULT')
  expect(await loadList('lichess', 'thibault')).toBeUndefined()
})

it('loads everything, keeps what it has when stopped, and goes on from there', async () => {
  const base = JSON.parse(readFileSync('tests/fixtures/lichess-games.ndjson', 'utf8').split('\n')[0]!)
  const { closeList, loadOlder, session, startImport, stop } = await import('../src/session')
  const { loadList } = await import('../src/lists')
  const { deleteAccount } = await import('../src/db')
  await deleteAccount('lichess', 'thibault')
  const total = 180
  vi.stubGlobal('fetch', async (input: string) => {
    const newest = Math.min(total, Number(new URL(input).searchParams.get('until') ?? total))
    return new Response(Array.from({ length: Math.min(50, newest) }, (_, i) => JSON.stringify({ ...base, id: `g${newest - i}`, createdAt: newest - i })).join('\n'))
  })
  const settled = (games: number) => vi.waitFor(() => expect([session.phase, session.list?.games.length]).toEqual(['idle', games]), 8000)
  startImport('lichess', 'thibault')
  await settled(50)
  loadOlder(() => false, Infinity)
  await vi.waitFor(() => expect(session.list!.games).toHaveLength(100), 8000)
  await stop()
  await settled(100)
  expect(await loadList('lichess', 'thibault')).toMatchObject({ games: { length: 100 }, more: true })
  await closeList()

  startImport('lichess', 'thibault')
  await vi.waitFor(() => expect(session.list?.checking).toBe(false), 8000)
  loadOlder(() => false, Infinity)
  await settled(total)
  expect(session.list!.more).toBe(false)
  expect(new Set(session.list!.games.map((g) => g.id)).size).toBe(total)
  expect(await loadList('lichess', 'thibault')).toMatchObject({ games: { length: total }, more: false })
}, 30_000)
