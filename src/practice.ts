const GAMES = 'your-blunders:games'

/** The games the player wants puzzles from, or null for all of them, games added later included. */
export function practiceGames(): ReadonlySet<string> | null {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(GAMES) ?? 'null')
    return Array.isArray(ids) && ids.length ? new Set(ids as string[]) : null
  } catch {
    // A damaged value only means the choice is forgotten.
    return null
  }
}

export function setPracticeGames(ids: ReadonlySet<string> | null) {
  if (ids) localStorage.setItem(GAMES, JSON.stringify([...ids]))
  else localStorage.removeItem(GAMES)
}
