import { expect, it } from 'vitest'
import { chessComProfile, lichessProfile } from '../src/profile'

it('reads a Lichess profile, without ratings for games never played', () => {
  const perfs = { blitz: { games: 9, rating: 1777 }, rapid: { games: 0, rating: 1500 }, chess960: { games: 5, rating: 1551 }, storm: {} }
  expect(lichessProfile({ username: 'Anna', title: 'WGM', flair: 'nature.seedling', perfs })).toEqual({
    name: 'Anna', title: 'WGM', picture: 'https://lichess1.org/assets/flair/img/nature.seedling.webp', ratings: { blitz: 1777 },
  })
  expect(lichessProfile({ username: 'bo', flair: '../x?' })).toEqual({ name: 'bo', ratings: {} })
})
it('reads a Chess.com profile and only takes pictures from its own image host', () => {
  const stats = { chess_daily: { last: { rating: 1508 } }, chess960_daily: { last: { rating: 1440 } }, chess_bullet: {}, fide: 1707 as never }
  const avatar = 'https://images.chesscomfiles.com/uploads/v1/user/41.jpeg'
  expect(chessComProfile({ username: 'erik', avatar }, stats)).toEqual({ name: 'erik', picture: avatar, ratings: { daily: 1508 } })
  expect(Object.keys(chessComProfile({ username: 'erik' }, { chess_rapid: { last: { rating: 2 } }, chess_bullet: { last: { rating: 1 } } }).ratings)).toEqual(['bullet', 'rapid'])
  expect(chessComProfile({ username: 'erik', avatar: 'https://example.com/a.png' }, {}).picture).toBeUndefined()
})
