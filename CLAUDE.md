# Walled City Grand Prix

A cartoon 3D kart racer round a toy-town Derry. Solo against two computer drivers, or online for up to four people in one shared room. Runs on Cloudflare (a Worker plus one Durable Object). Plain JavaScript modules and Three.js; there is no build step.

## Commands

- `npm run dev`: run it locally on http://localhost:8787 (Worker, room and game). Open two or three windows and press **Online** to race yourself.
- `npm run check`: every script parses, and every file the page loads exists.
- `npm test`: starts the Worker locally and plays a whole lobby → race → results flow over WebSockets (`test/room.test.mjs`).
- `npm run deploy` / `npm run deploy:staging`: deploy by hand. Normally the pipeline does this.

## Deploying

`.github/workflows/pipeline.yml` tests every push and pull request. A push to `main` deploys the live game. Staging (`walled-city-gp-staging`, its own room) is deployed by hand from the Actions tab: Run workflow → staging. The repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` must be set. Don't deploy from a branch to production; merge to `main`.

## Layout

- `src/worker.js`: the server. The Worker serves `public/` and passes `/ws` to the single `RaceRoom` Durable Object (`idFromName('main')`). The room keeps the lobby, starts races on a shared clock (`startAt`, server ms), relays car positions, owns the power-up boxes (one per player per lap; the item is picked by race position), and keeps the results. A race ends when every racer has finished, or 60 s after the first finish.
- `public/index.html`: all the screens. The start screen, lobby and power-ups sheet use the retro 16-bit look (class `retro`, Press Start 2P). The in-race HUD, touch pad, results and pause use Bungee/Nunito.
- `public/js/track.js`: the loop as waypoints, sampled every 2 m into arrays (`P` positions, `T` tangents, `R` right vectors, `W` widths, `Y` heights, `YP` heights with the jump ramp, `Z` zones). Samples `0..N-1` are the main loop. Craigavon Bridge's lower deck is a second road appended after them (`track.lower`: samples `N..N+M-1`, with lower sample `k` running alongside main sample `lower.a + k`). `near(x, z)` is a spatial-hash lookup of the nearest road sample. `groundHeight` cuts the roads into the land.
- `public/js/world.js`: builds everything you see: land, the Foyle, roads, bridges, the Walls and gates, landmarks, houses (instanced), shop signs, bunting, boxes. Purely visual; nothing here affects driving.
- `public/js/main.js`: the game. Driving physics (`drive`), car-to-car crashes (capsules with impulses, `collide`), the computer drivers (`aiDrive`, with `VMAX` speed planning), power-ups, camera, HUD, menus, and the online mode (`startOnlineRace`, `followRemote`, `onlineFx`).
- `public/js/cars.js`: the three cars, with models and handling numbers (`top`, `accel`, `steer`, `mu` tyre grip in m/s², `mass`, `boost`).
- `public/js/items.js`: the three power-ups (shamrock, pint, Roaring Meg), their odds and meshes.
- `public/js/audio.js`: all sound, made with Web Audio, including the trad jig. Phones only allow sound after a finished tap, so it unlocks on `pointerup`/`touchend`/`click`/`keydown`.
- `public/js/net.js`: the WebSocket client and clock sync (`serverNow()`). `available()` checks `api/hello`; the **Online** button only shows when that answers.
- `public/lib/`: Three.js r185 (`three.module.min.js` + `three.core.min.js`), vendored.

## How online play works

Each phone simulates only its own car and sends `{t:'s', rt, x, y, z, h, vx, vz, lap, idx, bk, p}` about 12 times a second. The other cars (`r.remote`) are drawn 0.15 s behind the shared race clock, interpolated between messages. In a crash with a remote car, only your own car is moved; their phone moves theirs. Boxes are requested with `{t:'box'}` and granted by the room. Spills and cannonballs are `{t:'fx'}` messages. The phone that gets hit decides whether it was hit, and tells the others (`spillGone`, `megHit`).

## Things to keep true

- Solo mode must keep working with no server: the same `public/` is also published as a Claude artifact, where outside connections are blocked and the Online button stays hidden.
- No build step or bundler. Keep files as plain ES modules that the browser loads directly.
- Phones first: test portrait (390×730) and landscape (844×390). Touch zones are found by nearest button rect (`zoneAt`).
- Handling was tuned by feel; if you change `turnRate`, `mu` or the steering caps, re-check that the computer drivers still make both bridge decks.
- `window.__DK` is a test hook (step the game by hand, `game.auto` autopilot, `noRender`). Keep it.
