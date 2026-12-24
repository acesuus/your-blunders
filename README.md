# Blunders

A phone-first chess app that takes you back to your own blunders to find better moves. Enter a Lichess or Chess.com username and choose which games to check. Stockfish analyzes them on your device, and every blunder comes back as "You played X here. Find a better move." Fix one on the first try and it is done. Miss it and it goes to the back of the line.

It is a static site: no backend, account, API key or paid service. Blunders are stored only in your browser.

## Run it locally

Needs Node.js 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Run the tests, then build and preview the production version:

```bash
npm test
```

```bash
npm run build
```

```bash
npm run preview
```

Offline support works only in the production build, over `https://` or on `localhost`.

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository, on the `main` branch. On a free GitHub plan the repository must be public.
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push a commit, or run **Deploy to GitHub Pages** from the **Actions** tab.

The app appears at `https://<user>.github.io/<repository>/`. Asset URLs are relative, so any subpath works without configuration. Any other static host works too: upload `dist/`. No special headers are needed.

If you deploy without the workflow, set `VITE_SOURCE_URL` to your public repository when you build, so the license file (**Settings → Licenses → Other licenses**) says where the source code is, as the GPL requires.

## How it works

| Part | File |
| --- | --- |
| Lichess and Chess.com import | `src/importer.ts` |
| Saved game lists | `src/lists.ts` |
| Search and filters | `src/filter.ts` |
| Player profiles (picture, title, ratings) | `src/profile.ts` |
| Stockfish worker and search queue | `src/engine.ts` |
| Score perspective and thresholds | `src/score.ts` |
| Blunder detection and answer checking | `src/analysis.ts` |
| When a blunder is asked (called a puzzle in the code) | `src/schedule.ts` |
| Why a move is good or bad | `src/explain.ts` |
| Analysis board | `src/ui/explore.ts`, `src/readout.ts` |
| IndexedDB storage | `src/db.ts` |
| Screens | `src/ui/` |
| Platform detection, install prompt | `src/platform.ts` |
| iOS and Material 3 styles | `src/styles/` |

- Each of your moves gets a quick search (150 ms per position) before and after the move. Drops of 0.12 or more in win chance are searched again for 700 ms, and a blunder is saved when the confirmed drop is at least 0.20.
- Searches are limited by time, so a slower phone searches less deeply and results can differ between devices.
- Import fetches the latest 50 standard games, and adds 50 more at a time while scrolling. "Load all" fetches the whole history, can be stopped, and goes on from there next time. Fetched games are saved on the device, so the list opens at once and offline while newer games are looked up. It can be searched by opponent or opening and filtered by kind of game, opening, dates (which fetches as far back as they need) and the first moves, played on a board. Moves are compared in the order they were played, so the same position by another route is not found. Up to 50 games can be analyzed in one go. Removing an account deletes its games and blunders from the device. Blunders from finished games can be fixed while the rest are analyzed.
- Explanations are written from the moves Stockfish expects next: checkmates, pieces won or lost, attacks and pieces saved. When none of those apply, they give your win chance.
- After a blunder, "Analyze" opens a board where either side can make any move. Stockfish looks at each position in three short passes, 1.5 seconds in all, and then rests. It lists the three best lines, and tapping a move in one plays it out. Numbers are in pawns: plus is good for White. It works offline and keeps one line of moves at a time.
- Blunders come from every analyzed game unless you choose some. Analyzing new games goes back to all of them. Skip sends a blunder to the back of the line.
- A blunder fixed on the first try is done and never comes back. A wrong or revealed one goes to the back of the line. Retries before moving on don't count.
- Requests go out one at a time, with a one-second pause between Chess.com monthly archives.
- Lichess answers 404 both for unknown users and for clients it takes for crawlers, so the app checks the profile before saying a user does not exist.
- The interface follows the device: iOS conventions on iPhone and iPad, Material 3 on Android and everything else. Both have light and dark themes. The markup is shared; the differences are in `src/styles/ios.css` and `src/styles/android.css`.
- `public/screenshots/` holds the images Android shows in its install sheet. They are not cached for offline use.
- The PNG icons are committed. After editing `public/icons/icon.svg`, regenerate them with `node scripts/make-icons.cjs` (needs Playwright).

## Licence

GPL-3.0-or-later; see [LICENSE](LICENSE). Stockfish and chessground are GPL, so the combined app has to be too.

| Shipped dependency | Licence | Source |
| --- | --- | --- |
| Stockfish.js 19 (lite, single-threaded) | GPL-3.0 | [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js/tree/v19.0.2), based on [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish) |
| @lichess-org/chessground | GPL-3.0-or-later | [lichess-org/chessground](https://github.com/lichess-org/chessground) |
| chess.js | BSD-2-Clause | [jhlywa/chess.js](https://github.com/jhlywa/chess.js) |
| idb | ISC | [jakearchibald/idb](https://github.com/jakearchibald/idb) |
| Material Symbols (Android icons) | Apache-2.0 | [google/material-design-icons](https://github.com/google/material-design-icons), packaged by [marella/material-symbols](https://github.com/marella/material-symbols) |
| Ionicons (iOS icons) | MIT | [ionic-team/ionicons](https://github.com/ionic-team/ionicons) |
| vite-plugin-pwa, Workbox | MIT | [vite-pwa/vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa), [googlechrome/workbox](https://github.com/googlechrome/workbox) |

The build copies the licence texts into `licenses/`, and the Settings screen links to them.
