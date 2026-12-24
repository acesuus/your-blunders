import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { allGames, allPuzzles, deleteAccount, deleteAll, finishGame, pendingGames, queueGames } from '../src/db'
import type { GameRecord, Puzzle } from '../src/types'

const game: GameRecord = {
  id: 'lichess:abc:w', site: 'lichess', username: 'me', color: 'w', opponent: 'them', playedAt: 5,
  url: 'https://lichess.org/abc', moves: ['e2e4', 'e7e5', 'd1h5'], status: 'pending',
}
const puzzle: Puzzle = {
  id: 'lichess:abc:w:2', gameId: game.id, site: 'lichess', color: 'w', opponent: 'them', playedAt: 5, url: game.url,
  fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', history: ['e2e4', 'e7e5'],
  playedUci: 'd1h5', playedSan: 'Qh5', bestUci: 'g1f3', bestSan: 'Nf3', winBefore: 0.5, winAfter: 0.2,
  stage: 0, due: '2026-01-01', solved: false, lastReviewed: null,
}
beforeEach(deleteAll)

describe('storage', () => {
  it('skips games that are already stored and finishes games atomically', async () => {
    expect(await queueGames([game])).toEqual([game])
    await finishGame(game, [puzzle])
    expect(await queueGames([game], [game.id])).toEqual([])
    expect(await allGames()).toHaveLength(1)
    expect(await pendingGames()).toEqual([])
    expect(await allPuzzles()).toEqual([puzzle])
  })
  it('drops games the user turned down, but only unfinished ones', async () => {
    const other = { ...game, id: 'lichess:def:w' }
    await queueGames([game, other])
    await finishGame(game, [])
    await queueGames([], [game.id, other.id])
    expect((await allGames()).map((g) => g.id)).toEqual([game.id])
  })
  it('removes one account with its puzzles and leaves the others alone', async () => {
    const others = [{ ...game, id: 'chesscom:live/1:w', site: 'chesscom' as const }, { ...game, id: 'lichess:def:w', username: 'me2' }]
    const theirs = others.map((g) => ({ ...puzzle, id: `${g.id}:2`, gameId: g.id }))
    await finishGame(game, [puzzle])
    for (const [i, g] of others.entries()) await finishGame(g, [theirs[i]!])
    await deleteAccount('lichess', 'ME')
    expect((await allGames()).map((g) => g.id).sort()).toEqual(others.map((g) => g.id).sort())
    expect((await allPuzzles()).map((p) => p.id).sort()).toEqual(theirs.map((p) => p.id).sort())
  })
})
