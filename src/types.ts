export type Site = 'lichess' | 'chesscom'
export type Color = 'w' | 'b'

export interface GameRecord {
  /** site:gameId:color. Colour is part of the key so both players of one game can be imported. */
  id: string
  site: Site
  username: string
  color: Color
  opponent: string
  /** Epoch milliseconds. */
  playedAt: number
  url: string
  /** Moves in UCI notation, from the standard starting position. */
  moves: string[]
  /** For the player. Missing when the site doesn't say. */
  result?: 'win' | 'loss' | 'draw'
  /** How it ended, in words that fit after "by" or "on", such as "checkmate" or "time". */
  ending?: string
  /** Such as "blitz". */
  speed?: string
  status: 'pending' | 'done'
}

export interface Puzzle {
  /** gameRecordId:ply */
  id: string
  gameId: string
  site: Site
  color: Color
  opponent: string
  playedAt: number
  url: string
  fen: string
  /** UCI moves that lead to `fen`, so the engine can see repetitions. */
  history: string[]
  playedUci: string
  playedSan: string
  bestUci: string
  bestSan: string
  /** Win chance (0 to 1) for the user, before and after the blunder. */
  winBefore: number
  winAfter: number
  /** Successful reviews in a row. */
  stage: number
  /** Local calendar day, YYYY-MM-DD. */
  due: string
  /** Found an acceptable move at least once. */
  solved: boolean
  lastReviewed: number | null
}
