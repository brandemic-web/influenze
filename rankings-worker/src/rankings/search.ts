/**
 * Searches, through the backend's POST /website/rankings/search (it holds the
 * InsightIQ key and logs every search's cost). A page is filled tier by
 * tier, asking only for the creators still missing.
 */

import { lookupRequest, searchBands, searchRequest, type SearchRequest } from "./recipe.ts";
import { beatsBenchmark, creatorEntry, removalKey } from "./ranking.ts";
import type { Platform, Profile, RankingPage, TierName } from "./types.ts";

/** Gap between searches. InsightIQ allows about 3 a second. */
export const SEARCH_SPACING_MS = 400;
export const RETRY_WAITS_MS = [2000, 4000, 8000];
/** Searches into one tier: the first, plus a couple further down when creators had to be skipped. Bounds the spend. */
export const MAX_SEARCHES_PER_TIER = 3;
/** InsightIQ only pages through a search while limit + offset stays under this. */
export const SEARCH_RESULTS_CAP = 500;
/** A tier's next offset once its results have run out. */
export const TIER_DONE = -1;

export interface SearchResult {
	data: Profile[];
	totalResults: number | null;
}

export class SearchError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

export type SearchFn = (page: string, request: SearchRequest) => Promise<SearchResult>;

/** What a search needs: the search itself, a way to wait, and a count of searches made (each one costs money). */
export interface Searcher {
	search: SearchFn;
	sleep: (ms: number) => Promise<void>;
	searches: number;
}

/** The backend's search route, with the shared key. A refused or failed call throws SearchError with its status. */
export function backendSearch(backendUrl: string, key: string, fetcher: typeof fetch = fetch): SearchFn {
	return async (page, search) => {
		const res = await fetcher(`${backendUrl.replace(/\/$/, "")}/website/rankings/search`, {
			method: "POST",
			headers: { "content-type": "application/json", "x-rankings-key": key },
			body: JSON.stringify({ page, search }),
		});
		if (!res.ok) throw new SearchError(res.status, `search for ${page} failed: HTTP ${res.status}`);
		const body = (await res.json()) as { data?: Profile[]; metadata?: { total_results?: number } };
		return { data: body.data ?? [], totalResults: body.metadata?.total_results ?? null };
	};
}

/** One search, spaced from the last and waiting out InsightIQ's rate limit a few times. */
async function searchOnce(s: Searcher, page: string, request: SearchRequest): Promise<SearchResult> {
	if (s.searches) await s.sleep(SEARCH_SPACING_MS);
	for (let attempt = 0; ; attempt++) {
		try {
			s.searches++;
			return await s.search(page, request);
		} catch (err) {
			const wait = RETRY_WAITS_MS[attempt];
			if (!(err instanceof SearchError) || err.status !== 429 || wait === undefined) throw err;
			await s.sleep(wait);
		}
	}
}

export type Offsets = Partial<Record<TierName, number>>;

/**
 * Fill the page tier by tier, biggest first, each search asking only for
 * the creators still missing, under that tier's own engagement floor. A
 * tier is searched again further down when it returned creators the page
 * can't use (removed, already found, or in `skip`).
 *
 * `want` defaults to the page's size; a refill asks for just the gap.
 * `start` is where each tier's last search stopped. Returns every new
 * profile, the total InsightIQ reported, and where each tier stopped.
 */
export async function searchTiers(
	s: Searcher,
	page: RankingPage,
	removed: Set<string>,
	{ want, start, skip }: { want?: number; start?: Offsets; skip?: Set<string> } = {},
): Promise<{ data: Profile[]; totalResults: number; offsets: Offsets }> {
	const r = page.recipe;
	const wanted = want ?? r.creatorsPerPage;
	const profiles: Profile[] = [];
	const seen = new Set([...(skip ?? [])].map((h) => h.toLowerCase()));
	const offsets: Offsets = { ...start };
	let usable = 0;
	let total = 0;
	for (const band of searchBands(r)) {
		let offset = offsets[band.tier] ?? 0;
		if (offset === TIER_DONE) continue;
		for (let attempt = 0; attempt < MAX_SEARCHES_PER_TIER; attempt++) {
			if (usable >= wanted) break;
			const need = Math.min(wanted - usable, SEARCH_RESULTS_CAP - 1 - offset);
			if (need <= 0) {
				offset = TIER_DONE;
				break;
			}
			const result = await searchOnce(s, page.path, searchRequest(page, band, { limit: need, offset }));
			if (offset === 0) total += result.totalResults ?? 0;
			for (const profile of result.data) {
				const handle = String(profile.platform_username ?? "");
				if (!handle || seen.has(handle.toLowerCase())) continue;
				seen.add(handle.toLowerCase());
				profiles.push(profile);
				const entry = creatorEntry(profile, r.plat);
				if (beatsBenchmark(entry, r.plat) && !removed.has(removalKey(r.plat, handle))) usable++;
			}
			offset += result.data.length;
			if (result.data.length < need) {
				offset = TIER_DONE; // this tier has nothing more to give
				break;
			}
		}
		offsets[band.tier] = offset;
		if (usable >= wanted) break;
	}
	return { data: profiles, totalResults: total, offsets };
}

/** One named creator with the same numbers a page search returns, or null. Costs one creator. */
export async function findCreator(s: Searcher, plat: Platform, handle: string, page: string): Promise<Profile | null> {
	const result = await searchOnce(s, page, lookupRequest(plat, handle));
	const wanted = handle.trim().replace(/^@+/, "").toLowerCase();
	return result.data.find((p) => String(p.platform_username ?? "").toLowerCase() === wanted) ?? null;
}
