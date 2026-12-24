# Walled City Grand Prix

A cartoon kart race on four tracks: the Walled City of Derry (over the Peace Bridge, either deck of Craigavon Bridge, through the Walls and round the Diamond), the Causeway Coast, Foyle Docks and the mountain roads of Inishowen. Six cars, from a two-tone Mercedes to a tractor and an ice cream van. Drift for boosts, do tricks off the ramps, and collect wee buns for top speed. On your own: a Grand Prix over all four tracks, a single race, or a time trial against your own ghost. Online: up to six people, with computer drivers in the empty places.

## Run it locally

Needs Node.js 20 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:8787. To try online play, open two or three windows and press **Race online** in each.

## Test

```sh
npm run check   # scripts parse, files the page loads exist
npm test        # starts the Worker locally and plays a full online race over WebSockets
```

## Deploys

GitHub Actions (`.github/workflows/pipeline.yml`):

- **Every push and pull request:** checks, the room tests, and a dry-run build of the Cloudflare config.
- **Push to `main`:** deploys the live game to Cloudflare.
- **Staging:** Actions tab → *Test and deploy* → *Run workflow* → `staging`. Staging is a separate copy (`walled-city-gp-staging`) with its own room.

### One-time setup

In the GitHub repo, open Settings → Secrets and variables → Actions and add:

- `CLOUDFLARE_API_TOKEN`: in the Cloudflare dashboard, open My Profile → API Tokens → Create Token, and use the **Edit Cloudflare Workers** template.
- `CLOUDFLARE_ACCOUNT_ID`: shown on the Workers & Pages overview page in the Cloudflare dashboard.

The first deploy prints the game's address, `https://walled-city-gp.<your-subdomain>.workers.dev`, and the address also appears on the *production* environment in GitHub.

## How it's built

See `CLAUDE.md` for the layout, how online play works and the things to keep true when changing it.

## Credits

The flute, fiddle and guitar notes in `public/audio` are from [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) by Nicholaus P. Brosowsky, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); trimmed and re-encoded.

## Cost

A few friends racing fits easily in Cloudflare's free plan. A four-player race uses roughly 400 of the 100,000 Durable Object requests allowed per day.
