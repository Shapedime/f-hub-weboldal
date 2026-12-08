# Shape Volley

Shape Volley is a ShapeDime site with games, a casino, Python challenges and a group chat. Members share one virtual currency, the **Dime** (◆). Dime has no real-money value.

- **Accounts.** Members register with an email address and password. Google sign-in turns on once the admin pastes an OAuth Client ID in **Admin → Beállítások**; it needs HTTPS. The admin account is `ShapeDime`. The repository stores only the SHA-256 hash of the founder's email address, and a verified Google sign-in with that address links to the admin account.
- **Economy.** New members get 1000 ◆ starting capital. The daily bonus is 200 ◆, plus 50 ◆ for each day of a streak, up to +300 ◆. Members can send Dime to each other. Achievements pay bonuses, and there are leaderboards.
- **Beach Volley rewards.** Story chapters pay 500, 1000, 2000, 5000 and 10000 ◆ once per account. The game page reads the local Unity autosave. Online wins pay 200 ◆ up to 1000 ◆ per day when both teams include a signed-in player. The room relay observes results from the host and requires an opposing guest to acknowledge the final snapshot.
- **Casino.**
  - European roulette: single zero, every standard inside and outside bet. A bet covering *k* numbers pays 36/*k* − 1 to 1.
  - Blackjack: 6 decks, the dealer stands on soft 17 and peeks for blackjack, blackjack pays 3:2, insurance pays 2:1. Double after split is allowed, up to 4 hands; split aces get one card each. Shared tables seat five people. The first wager opens a ten-second betting window. The server deals automatically to players with funded bets when that window closes.
  - Mines: close a round after any safe reveal, or clear all safe tiles for automatic payout. The server draws the grid and applies a 97% nominal return with whole-Dime rounding and a payout limit.
  - Ball Slots: three independent 20-position reels with 96.975% paid return. The homepage has one free spin per Budapest calendar day and pays 4000 ◆ for three volleyballs.
  - The server draws every outcome with `random_int`. The browser never sees the dealer's hole card.
- **Python challenges.** There are 10 beginner, 5 medium, 3 hard and 1 "ultra giga mega pro" challenge in `src/data/challenges.json`. Code runs in the browser in Pyodide, inside a Web Worker with a time limit. Each challenge pays its reward once.
- **Arcade games.** Reflex Pulse, Dime Drop and Shape Memory. The server checks each run's score against its duration and limits rewards per day.
- **Dime shop and milestones.** Nine permanent arcade variants can be unlocked for yourself or gifted by username. Unlocks and Dime charges share a transaction. The achievements page shows progress from completed Beach Volley matches, story chapters, shop purchases and arcade play, including one-time claimable bonuses.
- **Social.** The site has a group chat with @mentions, online presence, notifications and profile pictures. It shows browser notifications while a tab is open in the background, and it can be installed as a PWA.

## Development

```sh
npm ci
npm run api   # PHP API on 127.0.0.1:8000 (PHP 7.3+ with pdo_sqlite)
npm run dev   # Vite proxies /api to the PHP server
```

`npm run build` writes the site to `dist/`. The Deploy workflow publishes `dist/` to the Apache host over FTP when `main` changes. The build also copies Pyodide from `node_modules` to `pyodide/`, so the Python challenges need no CDN.

### API and data

- `public/api/index.php` is the single entry point: `api/index.php?a=<module>.<action>`. The modules live in `public/api/lib/`, which `.htaccess` closes to direct access. Requests must be JSON POSTs with the `X-SV: 1` header.
- Data is stored in one SQLite database. The API creates it on first use and migrates it in place.
- The data directory is the first writable location in this list:
  1. `SV_DATA_DIR`
  2. `api/data/`
  3. `../shapeverse-data/` next to the document root
  4. the system temp directory
- The data directory is denied to the web. The deploy never uploads or deletes it.
- `api/index.php?a=health` and **Admin** report where the data lives and whether that place survives restarts.

### Checks

```sh
npm run lint
SV_DATA_DIR=/tmp/sv php -S 127.0.0.1:8000 -t dist
node scripts/api-smoke.mjs http://127.0.0.1:8000 [adminPassword]
php scripts/sim/roulette.php
php scripts/sim/blackjack.php
python3 scripts/check-challenges.py <solutions-dir>
```

The simulations run the production game engines:

| Game | Result | Expected |
|---|---|---|
| Roulette | return to player ≈ 97.3% | 36/37 |
| Blackjack | house edge ≈ 0.35% over 12 million hands | basic strategy |

## Beach Volley

In Unity, run **Tools → Build Beach Volley for f-hub**. Import the generated output and build the website:

```sh
npm run import:unity -- "C:/path/to/Unity/project/Builds/WebGL"
npm run build
```

Commit the imported files under `unity-data/release/`. The importer reads the generated Unity index and keeps each file in parts of up to 64 MiB. At build time, the site joins the parts, generates a content fingerprint for browser caching, and keeps Unity's startup and background file lists separate.

The progressive build uses gzip. `unity-build.php` serves the files with their compression and MIME headers so the browser can decompress the downloads and compile WebAssembly while it streams. The host must accept `PATH_INFO` for PHP scripts. The website can also build from the original monolithic files in `public/beach-volley/Build/` and `unity-data/part-*` when no release has been imported.

The room endpoint needs PHP 7.3+ with a writable system temporary directory. It holds up to four players per room and relays match inputs, snapshots and effects. The creating browser runs the simulation. Rooms use temporary random tokens and expire after disconnect. Game traffic uses temporary room files, and signed-in rewards use SQLite. The host can still control the simulation, and story progress comes from local browser data. These signals suit a demo with virtual points. Use valid HTTPS before relying on room privacy against anyone who can intercept traffic.

For local online testing, run `php -S 127.0.0.1:8962 -t dist` after building, then create and join a room from two browser profiles.
