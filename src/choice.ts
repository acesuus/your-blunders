import type { GameRecord } from './types'

/** Analysis runs on the phone with the app open, so one batch stays a reasonable size. */
export const MAX_BATCH = 50

/** Every game that isn't analyzed yet, newest first, up to one batch. */
export function chooseAll(games: GameRecord[], done: ReadonlySet<string>): Set<string> {
  return new Set(games.filter((g) => !done.has(g.id)).slice(0, MAX_BATCH).map((g) => g.id))
}

/** After older games load, "everything" stays everything, and a hand-made choice stays as it was. */
export function chooseAfterLoading(chosen: ReadonlySet<string>, before: GameRecord[], after: GameRecord[], done: ReadonlySet<string>): Set<string> {
  const all = chooseAll(before, done)
  const hadAll = chosen.size > 0 && chosen.size === all.size && [...all].every((id) => chosen.has(id))
  return hadAll ? chooseAll(after, done) : new Set(chosen)
}
