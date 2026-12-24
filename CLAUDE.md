# Walled City Grand Prix

A cartoon 3D kart racer round a toy-town Derry. Solo against five computer drivers (a four-race Grand Prix, one race, or a time trial against your ghost), or online for up to six people in one shared room, with computer drivers in the empty places. Runs on Cloudflare (a Worker plus one Durable Object). Plain JavaScript modules and Three.js; there is no build step.

## Commands

- `npm run dev`: run it locally on http://localhost:8787 (Worker, room and game). Open two or three windows and press **Race online** to race yourself.
- `npm run check`: every script parses, and every file the page loads exists.
- `npm test`: starts the Worker locally and plays a whole lobby → race → results flow over WebSockets (`test/room.test.mjs`), and tests the computer drivers, reconnecting and the fastest-laps board (`test/drivers.test.mjs`). Each file starts its own Worker with its own storage, through `test/helper.mjs`.
- `npm run deploy` / `npm run deploy:staging`: deploy by hand. Normally the pipeline does this.

## Deploying

`.github/workflows/pipeline.yml` tests every push and pull request. A push to `main` deploys the live game. Staging (`walled-city-gp-staging`, its own room) is deployed by hand from the Actions tab: Run workflow → staging. The repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` must be set. Don't deploy from a branch to production; merge to `main`.

## Layout

- `src/worker.js`: the server. The Worker serves `public/` and passes `/ws` to the single `RaceRoom` Durable Object (`idFromName('main')`). The room keeps the lobby, starts races on a shared clock (`startAt`, server ms), relays car positions, owns the power-up boxes (one per player per lap; the item is picked by race position), and keeps the results, the points and the fastest-laps board (`/api/records`, in Durable Object storage). A race ends when every person has finished, or 60 s after the first person does; computer drivers never hold it up.
- `public/index.html`: all the screens. The start screen, lobby and power-ups sheet use the retro 16-bit look (class `retro`, Press Start 2P). The in-race HUD, touch pad, results and pause use Bungee/Nunito.
- `public/js/track.js`: the loop as waypoints, sampled every 2 m into arrays (`P` positions, `T` tangents, `R` right vectors, `W` widths, `Y` heights, `YP` heights with the jump ramp, `Z` zones). Samples `0..N-1` are the main loop. Craigavon Bridge's lower deck is a second road appended after them (`track.lower`: samples `N..N+M-1`, with lower sample `k` running alongside main sample `lower.a + k`). `near(x, z)` is a spatial-hash lookup of the nearest road sample. `groundHeight` cuts the roads into the land.
- `public/js/world.js`: builds everything you see: land, the Foyle, roads, bridges, the Walls and gates, landmarks, houses (instanced), shop signs, bunting, boxes. Purely visual; nothing here affects driving. Triangles must run anticlockwise seen from outside, or they aren't drawn (the roads and roofs were once inside out). At the end `bakeStatic` merges everything that shares a material into one mesh; anything that moves must have `userData.live = true` or be an instanced mesh.
- `public/js/moods.js`: the four settings (`day`, `sunset`, `halloween`, `christmas`): light, sky, fog, shadows, snow, stars, fireworks. Visual only.
- `public/js/quality.js`: watches the frame rate and steps down resolution and shadows on slower phones.
- `public/js/ghost.js`: records time trial laps and plays the best one back.
- `public/js/main.js`: the game. Driving physics (`drive`), slipstreaming (`updateDraft`), car-to-car crashes (capsules with impulses, `collide`), the computer drivers (`aiDrive`, with `VMAX` speed planning; `RIVALS` sets each difficulty level), power-ups, the Grand Prix (`game.cup`, `cupStandings`) and time trial (`game.kind === 'trial'`), camera, HUD, menus, and the online mode (`startOnlineRace`, `followRemote`, `onlineFx`).
- `public/js/cars.js`: the six cars, with models and handling numbers (`top`, `accel`, `steer`, `mu` tyre grip in m/s², `mass`, `boost`).
- `public/js/items.js`: the three power-ups (shamrock, pint, Roaring Meg), their odds and meshes. A box gives you one to hold (`r.item`); the Power-up button or E uses it (`spendItem`).
- `public/js/band.js`: the marching band that crosses at Ebrington (`track.parade`). Marchers' places come only from the race clock, so all phones see the same parade; who gets knocked over is worked out on each phone (cosmetic, plus a little speed off your own car).
- `public/js/audio.js`: all sound, made with Web Audio. The trad jig and the band's march play recorded flute, fiddle and guitar notes from `public/audio/` (CC BY 3.0: keep `CREDITS.txt` and the credit on the How to play sheet); if those can't load, synthesised voices play instead. Phones only allow sound after a finished tap, so it unlocks on `pointerup`/`touchend`/`click`/`keydown`.
- `public/js/net.js`: the WebSocket client and clock sync (`serverNow()`). `available()` checks `api/hello`; when that answers, the main button is **Race online** and **Solo** is the second one.
- `public/lib/`: Three.js r185 (`three.module.min.js` + `three.core.min.js`), vendored.

## How online play works

Each phone simulates its own car and sends `{t:'s', rt, x, y, z, h, vx, vz, lap, idx, bk, p}` about 12 times a second. The other cars (`r.remote`) are drawn 0.15 s behind the shared race clock, interpolated between messages. In a crash with a remote car, only your own car is moved; their phone moves theirs. Boxes are requested with `{t:'box'}` and granted by the room. Spills, cannonballs and spuds are `{t:'fx'}` messages. One racer's phone, the host (`game.hostId`), also simulates the computer drivers and sends them together as `{t:'bs', l:[…]}`; for everyone else they're ordinary remote cars. The room passes them to another phone (`{t:'host', id}`) if the host leaves or says nothing for 2.5 s. Messages about a computer driver carry its `id` (or `by`, in `fx`). If a signal drops mid-race the room holds the seat for 15 s, and the phone gets it back by reconnecting with the same `seat` key.

The phone that gets hit decides whether it was hit, and tells the others (`spillGone`, `megHit`, `spudHit`).

## Things to keep true

- Solo mode must keep working with no server: the same `public/` is also published as a Claude artifact, where outside connections are blocked and the main button opens the solo screen.
- No build step or bundler. Keep files as plain ES modules that the browser loads directly.
- Phones first: test portrait (390×730) and landscape (844×390). Touch zones are found by nearest button rect (`zoneAt`).
- Cars only pull while `r.in.gas` is set (the Go button, or ↑/W); `aiDrive` always sets it. The spud gun has `SPUDS` shots, refilled each lap (Spud button, or F).
- The page must never zoom: iPhones ignore `user-scalable=no`, so `main.js` also cancels double-taps and pinches. Real taps on buttons must still get through.
- Handling was tuned by feel; if you change `turnRate`, `mu` or the steering caps, re-check that the computer drivers still make both bridge decks.
- The car list lives in two places: `CARS` in `cars.js` and `DRIVERS` in `worker.js`. The same goes for `MOODS` (`moods.js` and `worker.js`).
- `window.__DK` is a test hook (step the game by hand, `game.auto` autopilot, `noRender`). Keep it.
