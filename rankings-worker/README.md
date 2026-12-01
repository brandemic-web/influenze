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

Routes now: `GET /health`, `GET /snapshot.json`. Refresh, refill and the
quarterly cron come with the port.

Run from the site's root (it uses the site's Wrangler):

```sh
npx wrangler types --config rankings-worker/wrangler.jsonc rankings-worker/worker-configuration.d.ts
npx tsc -p rankings-worker
npx wrangler deploy --config rankings-worker/wrangler.jsonc
```

CI does not deploy this Worker yet; deploy by hand.
