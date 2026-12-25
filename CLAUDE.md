# Walled City Grand Prix

A cartoon 3D kart racer round a toy-town Derry and three more tracks near it (the Causeway Coast, Foyle Docks and Inishowen). Solo against five computer drivers (a four-race Grand Prix, one race, or a time trial against your ghost), or online for up to six people in one shared room, with computer drivers in the empty places. Runs on Cloudflare (a Worker plus one Durable Object). Plain JavaScript modules and Three.js; there is no build step.

## Commands

- `npm run dev`: run it locally on http://localhost:8787 (Worker, room and game). Open two or three windows and press **Race online** to race yourself.
- `npm run check`: every script parses, and every file the page loads exists.
- `npm test`: starts the Worker locally and plays a whole lobby → race → results flow over WebSockets (`test/room.test.mjs`), and tests the computer drivers, reconnecting and the fastest-laps board (`test/drivers.test.mjs`). Each file starts its own Worker with its own storage, through `test/helper.mjs`.
- `npm run deploy` / `npm run deploy:staging`: deploy by hand. Normally the pipeline does this.

## Deploying

`.github/workflows/pipeline.yml` tests every push and pull request. A push to `main` deploys the live game. Staging (`walled-city-gp-staging`, its own room) is deployed by hand from the Actions tab: Run workflow → staging. The repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` must be set. Don't deploy from a branch to production; merge to `main`.

## Layout

- `src/worker.js`: the server. The Worker serves `public/` and passes `/ws` to the single `RaceRoom` Durable Object (`idFromName('main')`). The room keeps the lobby, starts races on a shared clock (`startAt`, server ms), relays car positions, owns the power-up boxes (one at a time per player, with a short wait between them; the item is picked by race position), and keeps the results, the points and the fastest-laps board (`/api/records`, in Durable Object storage). A race ends when every person has finished, or 60 s after the first person does; computer drivers never hold it up.
- `public/index.html`: all the screens. The start screen, lobby and power-ups sheet use the retro 16-bit look (class `retro`, Press Start 2P). The in-race HUD, touch pad, results and pause use Bungee/Nunito.
- `public/js/tracks.js`: the four tracks as data (`TRACKS`): waypoints, road surface and edging by zone, land and water heights, ramps, boost pads, boxes, what crosses the road, where the menu camera looks. Track order is the Grand Prix order.
- `public/js/track.js`: `buildTrack(id)` lays a track out at drawing size (2 m samples; `tracks.js` coordinates), then returns it grown by `SCALE` (roads by `ROAD`), which is what the race runs on (`SPACING` = 3 m). The drawing-size one is `track.base`. Its arrays: `P` positions, `T` tangents, `R` right vectors, `W` widths, `Y` heights, `YP` heights with the ramps, `Z` zones, `grip`. Samples `0..N-1` are the main loop. Craigavon Bridge's lower deck (Derry only) is a second road appended after them (`track.lower`: samples `N..N+M-1`, with lower sample `k` running alongside main sample `lower.a + k`; other tracks have `lower.M = 0`). `near(x, z)` is a spatial-hash lookup of the nearest road sample. `groundHeight` cuts the roads into the land.
- `public/js/world.js`: builds what every track shares (sky, water, land in tiles, roads and edging, ramps, lamps, trees, grass, crowds) in one group, which `remove()` throws away on a track change. It works from `track.base` and grows the whole group by `SCALE` at the end; things right beside the road are shrunk first (`k1`) so they suit the cars. Tight bends get chevron boards. The sun and sky light are kept between tracks. Purely visual; nothing here affects driving. Triangles must run anticlockwise seen from outside, or they aren't drawn. At the end `bakeStatic` merges everything that shares a material into one mesh; anything that moves must have `userData.live = true` or be an instanced mesh.
- `public/js/scene-*.js`: each track's own landmarks and land colours. `kit.js`: the shapes, materials and drawn textures they're all made from.
- `public/js/look.js`: what every surface shares, by adding to Three's own shader pieces: weathering, snow on top of things, haze towards the sun, the film curve, one noise texture, and the shared values (`U`: sky colours, sun, wetness, snow). A material with its own `onBeforeCompile` must call `share(sh)`, or it draws wrongly. `clean(material)` opts out of weathering and snow. Fine detail sits inside `if (uLite < .5)`, so slower phones skip it.
- `public/js/houses.js`: houses built from one drawn sheet of fronts and roofs, in blocks so that streets out of view are skipped.
- `public/js/fx.js`: the glow, sunbeams and speed blur drawn over the finished picture (`makePost`), wind streaks, and particles.
- `public/js/moods.js`: the four settings (`day`, `sunset`, `halloween`, `christmas`): light, sky, fog, shadows, snow, stars, fireworks. Visual only.
- `public/js/quality.js`: watches the frame rate and steps down resolution and shadows on slower phones.
- `public/js/ghost.js`: records time trial laps and plays the best one back, one for each track.
- `public/js/main.js`: the game. Driving physics (`drive`), slipstreaming (`updateDraft`), drifting (`r.drift`, `TIERS`), tricks, wee buns (`updateBuns`, local to each phone), changing track (`setTrack`, `withTrack`), car-to-car crashes (capsules with impulses, `collide`), the computer drivers (`aiDrive`, with `VMAX` speed planning; `RIVALS` sets each difficulty level), power-ups, the Grand Prix (`game.cup`, `cupStandings`) and time trial (`game.kind === 'trial'`), camera, HUD, menus, and the online mode (`startOnlineRace`, `followRemote`, `onlineFx`).
- `public/js/cars.js`: the six cars, with models (side-on outlines given a width, `slab` and `cabin`; each colour has a shine) and handling numbers (`top`, `accel`, `steer`, `mu` tyre grip in m/s², `mass`, `boost`).
- `public/js/items.js`: the three power-ups (shamrock, pint, Roaring Meg), their odds and meshes. A box gives you one to hold (`r.item`); the Power-up button or E uses it (`spendItem`).
- `public/js/band.js`: the marching band that crosses at Ebrington, or the sheep that cross in Inishowen (`track.parade`; tracks without one have no band). Marchers' places come only from the race clock, so all phones see the same parade; who gets knocked over is worked out on each phone (cosmetic, plus a little speed off your own car).
- `public/js/audio.js`: all sound, made with Web Audio. `tunes.js` holds the tunes, one for the menu and one for each track. They and the band's march play recorded flute, fiddle and guitar notes from `public/audio/` (CC BY 3.0: keep `CREDITS.txt` and the credit on the How to play sheet); if those can't load, synthesised voices play instead. Phones only allow sound after a finished tap, so it unlocks on `pointerup`/`touchend`/`click`/`keydown`.
- `public/js/net.js`: the WebSocket client and clock sync (`serverNow()`). `available()` checks `api/hello`; when that answers, the main button is **Race online** and **Solo** is the second one.
- `public/lib/`: Three.js r185 (`three.module.min.js` + `three.core.min.js`), vendored.

## How online play works

Each phone simulates its own car and sends `{t:'s', rt, x, y, z, h, vx, vz, lap, idx, bk, b, d, tr, ar, p}` about 12 times a second. The other cars (`r.remote`) are drawn 0.15 s behind the shared race clock, interpolated between messages. In a crash with a remote car, only your own car is moved; their phone moves theirs. Boxes are requested with `{t:'box'}` and granted by the room. Spills, cannonballs and spuds are `{t:'fx'}` messages. One racer's phone, the host (`game.hostId`), also simulates the computer drivers and sends them together as `{t:'bs', l:[…]}`; for everyone else they're ordinary remote cars. The room passes them to another phone (`{t:'host', id}`) if the host leaves or says nothing for 2.5 s. Messages about a computer driver carry its `id` (or `by`, in `fx`). If a signal drops mid-race the room holds the seat for 15 s, and the phone gets it back by reconnecting with the same `seat` key.

The phone that gets hit decides whether it was hit, and tells the others (`spillGone`, `megHit`, `spudHit`).

## Things to keep true

- Everything drawn is made in code: no image or model downloads. The road is drawn first and the sky last, so hidden parts cost nothing; keep that order. Big sets of copies go through `inBlocks`. When changing graphics, compare drawing time with the live version at detail 0 and 3 (`__DK.quality.set`).
- Solo mode must keep working with no server: the same `public/` is also published as a Claude artifact, where outside connections are blocked and the main button opens the solo screen.
- No build step or bundler. Keep files as plain ES modules that the browser loads directly.
- Phones first: test portrait (390×730) and landscape (844×390). Touch zones are found by nearest button rect (`zoneAt`).
- Controls must stay very simple, because everyone plays: left, right, and one round button (your power-up if you hold one, or else a spud; Space on a keyboard). The car goes by itself (`r.in.gas` is set unless braking; both thumbs together brake). Holding a turn through a real bend starts a slide by itself (`SLIDE_AFTER`, `bendAhead`), and letting go for longer than `EASE` ends it with the boost. A thumb that starts on the steering can't press the round button. ↓/S (brake, or slide while turning), E and F still work as extras. Don't add buttons. The spud gun has `SPUDS` shots, refilled each lap.
- A hit (`spinOut`) is always one whole turn that ends facing up the road: the spin (`twirl`) is only drawn, while the driving underneath brings the heading round to the road.
- The page must never zoom: iPhones ignore `user-scalable=no`, so `main.js` also cancels double-taps and pinches. Real taps on buttons must still get through.
- Handling was tuned by feel; if you change `turnRate`, `mu` or the steering caps, re-check that the computer drivers get round every track, and make both of Derry's bridge decks.
- Hitting things must stay smooth: a wall takes away the speed going into it and leads the nose round through the steering. Don't snap the heading, bounce the car or add a yaw kick. Cars only leave the ground at ramps.
- Cornering must take skill. Not steering should be at least twice as slow as driving properly, running wide should cost speed, and a good drift should beat braking. Don't add steering help, more grip or strong boosts without re-measuring that. Power-ups are a small edge (boosts add 14–24% top speed), and a hit is a short wobble with a safe spell after it (`r.safe`).
- Races must be close. `RIVALS` puts the computer drivers around the person playing (`spots`, metres ahead or behind), not all behind, and has them corner about as well as a drift. On Medium someone who drifts well should win most races by a few seconds, not lead from the start. Judge it with a driver that only presses left and right, and slides: `game.auto` doesn't, so it makes rivals look stronger than they are.
- Best laps, ghosts and the fastest-laps board are kept per track (`wcgp-best2-`, `wcgp-ghost2-`, `records2-`). If a change makes old times unbeatable or easy, move to a new number.
- The car list lives in two places: `CARS` in `cars.js` and `DRIVERS` in `worker.js`. The same goes for `MOODS` (`moods.js` and `worker.js`) and the tracks (`TRACKS` in `tracks.js` and `worker.js`).
- `window.__DK` is a test hook (step the game by hand, `game.auto` autopilot, `noRender`). Keep it.
