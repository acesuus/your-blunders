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

  startImport('lichess', 'thibault')
  await idle()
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
