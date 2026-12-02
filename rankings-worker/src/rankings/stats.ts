/**
 * Each page's numbers (InsightIQ spend, sign-ups, traffic) for the Studio's
 * Rankings screen. The backend works them out; this copies them into one
 * Sanity document, `rankingStats`, so the Studio reads them like any other
 * content and the browser never needs the backend's key.
 */

import type { SanityConfig } from "./sanity.ts";

export const STATS_ID = "rankingStats";

export interface BackendStats {
	pages: Record<string, { spend: unknown; signups: unknown; traffic: unknown }>;
	notes: string[];
	traffic_days: number;
}

export async function fetchStats(backendUrl: string, key: string, fetcher: typeof fetch = fetch): Promise<BackendStats> {
	const res = await fetcher(`${backendUrl.replace(/\/$/, "")}/website/rankings/stats`, { headers: { "x-rankings-key": key } });
	if (!res.ok) throw new Error(`stats failed: HTTP ${res.status}`);
	return (await res.json()) as BackendStats;
}

/** The rankingStats document: one entry per page, in path order. */
export function statsDocument(stats: BackendStats, now: Date = new Date()) {
	return {
		_id: STATS_ID,
		_type: STATS_ID,
		updatedAt: now.toISOString(),
		notes: stats.notes,
		trafficDays: stats.traffic_days,
		pages: Object.keys(stats.pages)
			.sort()
			.map((path) => ({ _key: path.replace(/[^A-Za-z0-9_-]/g, "_"), path, ...stats.pages[path] })),
	};
}

/** Replace the stats document. Needs a token that can write. */
export async function saveStats(cfg: SanityConfig, doc: ReturnType<typeof statsDocument>): Promise<void> {
	const res = await (cfg.fetch ?? fetch)(`https://${cfg.projectId}.api.sanity.io/v2024-01-01/data/mutate/${cfg.dataset}`, {
		method: "POST",
		headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
		body: JSON.stringify({ mutations: [{ createOrReplace: doc }] }),
	});
	if (!res.ok) throw new Error(`Sanity write failed: HTTP ${res.status}`);
}
