import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createBackup, parseBackup } from '../src/backup'
import { allGames, allPuzzles, deleteAll, finishGame, mergeBackup, pendingGames, queueGames, savePuzzle } from '../src/db'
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
  it('round-trips a backup and keeps the newer review', async () => {
    const newer = { ...puzzle, stage: 2, lastReviewed: 100 }
    const backup = parseBackup(JSON.stringify(createBackup([game], [puzzle])))
    await mergeBackup(backup.games, backup.puzzles)
    expect(await allGames()).toEqual([game])
    await savePuzzle(newer)
    await mergeBackup(backup.games, backup.puzzles)
    expect(await allPuzzles()).toEqual([newer])
  })
  it('refuses damaged or unsafe files', () => {
    const file = (p: object, g: object = {}) => JSON.stringify(createBackup([{ ...game, ...g }], [{ ...puzzle, ...p }]))
    expect(() => parseBackup(file({}))).not.toThrow()
    for (const bad of ['nope', 'null', '{}', file({ url: 'javascript:alert(1)' }), file({ bestUci: 'g1g5' }), file({ fen: 'x' }), file({ stage: -1 }), file({ playedSan: '<img>' }), file({}, { moves: ['e2e5'] })]) {
      expect(() => parseBackup(bad), bad.slice(0, 40)).toThrow()
    }
  })
})
