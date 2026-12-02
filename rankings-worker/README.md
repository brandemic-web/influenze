# Rankings service

A Cloudflare Worker (`influenze-rankings`, Brandemic Cloudflare account) for
the ranking pages. Plan: `backend/plans/2026-12-01_rankings_on_website.md`
in the backend repo.

| | |
|---|---|
| Page list the site builds from | R2 `influenze-rankings/snapshot.json`, served at `/snapshot.json` |
| Dated copies, run history | R2 `influenze-rankings` |
| Creator photos | R2 `influenze-media` under `rankings/`, public on media.influenze.ai |
| InsightIQ searches | The backend's `POST /website/rankings/search`, with `RANKINGS_API_KEY` |

Routes now: `GET /health`, `GET /snapshot.json`. The Studio webhook, the
Workflow and the quarterly cron are wired in step 7 of the plan.

## The code

`src/rankings/` holds the refresh and refill, ported from the backend's
Python (commit `9bd38be` on the IZ-238 branch):

| File | What it does |
|---|---|
| `recipe.ts` | Follower tiers, engagement benchmarks, a page's recipe as search requests |
| `ranking.ts` | The benchmark, rank score, quality gate and a page's snapshot entry |
| `arrange.ts` | Pins at their spots, the best of the rest around them, a bench of 5 |
| `removals.ts` | Removals for one page or every page |
| `search.ts` | Searches through the backend, tier by tier with offsets, rate-limit retries |
| `photos.ts` | Copies photos to `influenze-media` under `rankings/` |
| `refresh.ts` | A page refresh, the whole run, a refill, and syncing a page after a Studio edit |
| `sanity.ts`, `store.ts`, `rebuild.ts` | Pages and removals from Sanity, the snapshot in R2, the site rebuild |

Tests (Node's own runner, no extra packages): `npm run test:rankings`.

Run from the site's root (it uses the site's Wrangler):

```sh
npx wrangler types --config rankings-worker/wrangler.jsonc rankings-worker/worker-configuration.d.ts
npx tsc -p rankings-worker && npx tsc -p rankings-worker/test
npm run test:rankings
npx wrangler deploy --config rankings-worker/wrangler.jsonc
```

CI does not deploy this Worker yet; deploy by hand.
