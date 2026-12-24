import { Chess } from 'chess.js'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { pgnToUci } from '../src/chess'
import { chessComOpening, gameSource, normalizeUsername, PAGE, parseLichessGames, takeChessComGames, type ImportOptions } from '../src/importer'
import { outcome } from '../src/outcome'

const fetchLatestGames = async (site: 'lichess' | 'chesscom', name: string, options: ImportOptions) => gameSource(site, name).next(options)

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const lichess = fixture('lichess-games.ndjson')
const month = JSON.parse(fixture('chesscom-month.json'))
const pause = async () => {}

/** Answers from a url-suffix table and records call order and overlap. */
function fakeFetch(routes: Record<string, [number, string]>) {
  const calls: string[] = []
  let active = 0
  const f = (async (input: string) => {
    expect(++active).toBe(1)
    calls.push(input)
    await new Promise((r) => setTimeout(r, 1))
    active--
    const hit = Object.entries(routes).find(([k]) => input.includes(k))
    if (!hit) throw new TypeError('Failed to fetch')
    return new Response(hit[1][1], { status: hit[1][0] })
  }) as unknown as typeof fetch
  return { f, calls }
}

describe('PGN parsing', () => {
  it('reads castling, en passant, promotion, comments and variations', () => {
    const pgn = '[Event "x"]\n[Result "*"]\n\n1. e4 {[%clk 0:01:00]} Nf6 2. e5 (2. Nc3 e5) 2... d5 3. exd6 e6 4. dxc7 Bd6 5. Nf3 O-O 6. cxb8=N *'
    expect(pgnToUci(pgn)).toEqual(['e2e4', 'g8f6', 'e4e5', 'd7d5', 'e5d6', 'e7e6', 'd6c7', 'f8d6', 'g1f3', 'e8g8', 'c7b8n'])
  })
  it('gives the same moves as the public history of chess.js', () => {
    const pgns: string[] = [...month.games.flatMap((g: { rules: string; pgn: string }) => (g.rules === 'chess' ? [g.pgn] : [])), ...lichess.trim().split('\n').map((line) => JSON.parse(line).pgn as string)]
    const compared = pgns.filter((pgn) => {
      const moves = pgn && pgnToUci(pgn)
      if (!moves) return false
      const chess = new Chess()
      chess.loadPgn(pgn)
      expect(moves).toEqual(chess.history({ verbose: true }).map((m) => m.lan))
      return true
    })
    expect(compared.length).toBeGreaterThan(10)
  })
  it('rejects variants and custom start positions', () => {
    expect(pgnToUci('[Variant "Atomic"]\n\n1. e4 *')).toBeNull()
    expect(pgnToUci('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *')).toBeNull()
  })
})

describe('Lichess', () => {
  it('parses saved games and skips variants', () => {
    const games = parseLichessGames(lichess, 'Thibault')
    expect(games).toHaveLength(3)
    expect(games[0]).toMatchObject({ id: 'lichess:S31fbFY9:b', color: 'b', opponent: 'opponent1', url: 'https://lichess.org/S31fbFY9' })
    expect(games[0]!.moves.slice(0, 3)).toEqual(['e2e4', 'c7c5', 'c2c3'])
    expect(games[1]!.color).toBe('w')
    expect(games.map((g) => g.result)).toEqual(['draw', 'win', 'loss'])
    expect(games.map(outcome)).toEqual(['Draw', 'Won by resignation', 'Lost by checkmate'])
    expect(games[0]!.speed).toBe('rapid')
  })
  it('asks for one page of games as ndjson', async () => {
    const { f, calls } = fakeFetch({ '/api/games/user/': [200, lichess] })
    expect(await fetchLatestGames('lichess', ' @thibault ', { fetch: f })).toHaveLength(3)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain(`/thibault?max=${PAGE}&`)
    expect(calls[0]).toContain('&opening=true')
  })
  it('tells an unknown user apart from a refused browser', async () => {
    const gone = fakeFetch({ '/games/user/': [404, ''], '/api/user/': [404, ''] })
    await expect(fetchLatestGames('lichess', 'nobody', { fetch: gone.f })).rejects.toMatchObject({ code: 'unknown-user' })
    const refused = fakeFetch({ '/games/user/': [404, ''], '/api/user/': [200, '{"id":"x"}'] })
    await expect(fetchLatestGames('lichess', 'somebody', { fetch: refused.f })).rejects.toMatchObject({ code: 'blocked' })
  })
})

describe('Chess.com', () => {
  it('parses a saved month, newest first, without variants', () => {
    const games = takeChessComGames([...month.games].sort((a, b) => b.end_time - a.end_time), 'Erik', 10)
    expect(games).toHaveLength(10)
    expect(games.every((g, i) => i === 0 || g.playedAt <= games[i - 1]!.playedAt)).toBe(true)
    expect(games.every((g) => g.opponent.startsWith('opponent'))).toBe(true)
    expect(games.every((g) => /^(Won|Lost|Draw) (by|on) \w/.test(outcome(g)))).toBe(true)
  })
  it('reads months from newest to oldest', async () => {
    const base = 'https://api.chess.com/pub/player/erik/games/'
    const { f, calls } = fakeFetch({
      archives: [200, JSON.stringify({ archives: ['2026/09', '2026/10', '2026/11', '2026/12'].map((m) => base + m) })],
      '2026/12': [200, JSON.stringify({ games: month.games.slice(-3) })],
      '2026/11': [200, JSON.stringify({ games: [] })],
      '2026/10': [200, JSON.stringify({ games: month.games.slice(0, -3) })],
      '2026/09': [200, '{}'],
    })
    const usable = takeChessComGames([...month.games], 'erik', 999)
    const waits = vi.fn(pause)
    expect(await fetchLatestGames('chesscom', 'Erik', { fetch: f, pause: waits })).toHaveLength(usable.length)
    expect(calls.map((c) => c.replace(base, ''))).toEqual(['archives', '2026/12', '2026/11', '2026/10', '2026/09'])
    expect(waits).toHaveBeenCalledTimes(4)
  })
})

describe('openings', () => {
  it('writes Chess.com links the way Lichess names openings', () => {
    const name = (end: string) => chessComOpening(`https://www.chess.com/openings/${end}`)
    expect(name('Four-Knights-Game-Glek-Variation-4...Bc5-5.Bg2')).toBe('Four Knights Game: Glek Variation')
    expect(name('Closed-Sicilian-Defense-Fianchetto-Variation...5.Nge2-e6')).toBe('Sicilian Defense: Fianchetto Variation')
    expect(name('Modern-Defense-with-1-e4...3.Nf3-d6-4.Be2')).toBe('Modern Defense')
    expect(name('Queens-Gambit-Declined-Exchange-Variation')).toBe("Queen's Gambit Declined: Exchange Variation")
    expect(name('Caro-Kann-Defense')).toBe('Caro-Kann Defense')
    expect([name('Undefined'), chessComOpening(undefined)]).toEqual([undefined, undefined])
  })
})

describe('older games', () => {
  const base = JSON.parse(lichess.split('\n')[0]!)
  const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => JSON.stringify({ ...base, id: `g${from - i}`, createdAt: from - i })).join('\n')
  it('pages back through Lichess without repeats and knows when it ends', async () => {
    const last = 2001 - PAGE
    const { f, calls } = fakeFetch({ [`until=${last - 1}`]: [200, page(last, 4)], [`max=${PAGE}&pgn`]: [200, page(2000, PAGE)] })
    const source = gameSource('lichess', 'thibault')
    expect((await source.next({ fetch: f, pause })).map((g) => g.playedAt)).toEqual(Array.from({ length: PAGE }, (_, i) => 2000 - i))
    expect(source.exhausted).toBe(false)
    expect((await source.next({ fetch: f, pause })).map((g) => g.playedAt)).toEqual([last - 1, last - 2, last - 3])
    expect(source.exhausted).toBe(true)
    expect(calls).toHaveLength(2)
  })
  it('stops at the games that are saved and gives only the new ones', async () => {
    const { f, calls } = fakeFetch({ [`max=${PAGE}&pgn`]: [200, page(2000, PAGE)] })
    const source = gameSource('lichess', 'thibault', { known: new Set(['lichess:g1997:b', 'lichess:g1996:b']) })
    const fresh = await source.next({ fetch: f, pause })
    expect(fresh.slice(0, 3).map((g) => g.playedAt)).toEqual([2000, 1999, 1998])
    expect(fresh.some((g) => g.playedAt === 1997)).toBe(false)
    expect([source.joined, calls.length]).toEqual([true, 1])
  })
  it('says nothing is new instead of failing', async () => {
    const all = takeChessComGames([...month.games].sort((a, b) => b.end_time - a.end_time), 'erik', 999)
    const root = 'https://api.chess.com/pub/player/erik/games/'
    const { f } = fakeFetch({ archives: [200, JSON.stringify({ archives: [`${root}2026/12`] })], '2026/12': [200, JSON.stringify(month)] })
    const source = gameSource('chesscom', 'erik', { known: new Set([all[0]!.id]) })
    expect(await source.next({ fetch: f, pause })).toEqual([])
    expect([source.joined, source.exhausted]).toEqual([true, true])
  })
  it('continues from the oldest saved game', async () => {
    const all = takeChessComGames([...month.games].sort((a, b) => b.end_time - a.end_time), 'erik', 999)
    const root = 'https://api.chess.com/pub/player/erik/games/'
    const { f, calls } = fakeFetch({ archives: [200, JSON.stringify({ archives: ['2026/12', '2027/03'].map((m) => root + m) })], '2026/12': [200, JSON.stringify(month)] })
    const source = gameSource('chesscom', 'erik', { before: all[2]!.playedAt })
    expect((await source.next({ fetch: f, pause })).map((g) => g.id)).toEqual(all.slice(3).map((g) => g.id))
    expect(calls).toHaveLength(2)
  })
  it('keeps the rest of a Chess.com month and can retry after a failure', async () => {
    const root = 'https://api.chess.com/pub/player/erik/games/'
    const played = month.games.filter((g: { rules: string }) => g.rules === 'chess')
    const many = Array.from({ length: PAGE + 7 }, (_, i) => ({ ...played[0], url: `https://www.chess.com/game/live/${i}`, end_time: 1000 + i }))
    const routes: Record<string, [number, string]> = {
      archives: [200, JSON.stringify({ archives: [`${root}2026/11`, `${root}2026/12`] })],
      '2026/12': [200, JSON.stringify({ games: many })],
      '2026/11': [429, ''],
    }
    const { f, calls } = fakeFetch(routes)
    const source = gameSource('chesscom', 'erik')
    const first = await source.next({ fetch: f, pause })
    const usable = many.length
    await expect(source.next({ fetch: f, pause })).rejects.toMatchObject({ code: 'rate-limit' })
    routes['2026/11'] = [200, '{"games":[]}']
    const rest = await source.next({ fetch: f, pause })
    expect(first.length + rest.length).toBe(usable)
    expect(new Set([...first, ...rest].map((g) => g.id)).size).toBe(usable)
    expect(calls.filter((c) => c.endsWith('2026/12'))).toHaveLength(1)
    expect(source.exhausted).toBe(true)
  })
})

describe('messages', () => {
  const code = (site: 'lichess' | 'chesscom', routes: Record<string, [number, string]>) =>
    fetchLatestGames(site, 'erik', { fetch: fakeFetch(routes).f, pause }).then(() => 'ok', (e) => e.code)
  it('covers each failure', async () => {
    expect(await code('lichess', { '/games/': [200, ''] })).toBe('no-games')
    expect(await code('chesscom', { archives: [200, '{"archives":[]}'] })).toBe('no-games')
    expect(await code('chesscom', { archives: [404, '{}'] })).toBe('unknown-user')
    expect(await code('chesscom', { archives: [403, ''] })).toBe('blocked')
    expect(await code('lichess', { '/games/': [429, ''] })).toBe('rate-limit')
    expect(await code('lichess', { '/games/': [503, ''] })).toBe('server')
    expect(await code('lichess', {})).toBe('unreachable')
    vi.stubGlobal('navigator', { onLine: false })
    expect(await code('lichess', {})).toBe('offline')
    vi.unstubAllGlobals()
  })
  it('rejects names that cannot exist', () => {
    expect(() => normalizeUsername('../x')).toThrow()
  })
})
