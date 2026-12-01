/** Test pages, profiles and fakes for the search, photos and store. The logic under test runs for real. */

import type { SearchRequest } from "../src/rankings/recipe.ts";
import type { Deps, Store } from "../src/rankings/refresh.ts";
import { SearchError, type Searcher } from "../src/rankings/search.ts";
import type { Pin, Platform, Profile, RankingPage, Recipe, Snapshot } from "../src/rankings/types.ts";

export const INDIA = "loc-india";

export function recipe(overrides: Partial<Recipe> = {}): Recipe {
	return {
		plat: "IG", location: "India", locationId: INDIA, interest: null, topic: null, language: null,
		minFollowers: null, maxFollowers: null, tier: null, audienceLocation: null, audienceLocationId: null,
		audienceLocationPercent: 50, audienceInterest: null, audienceInterestPercent: 20, verified: false,
		accountType: null, engagementFloor: 0.88, creatorsPerPage: 3, ...overrides,
	};
}

export function page(
	path: string,
	{ plat = "IG", status = "active", keep = 3, locationId = INDIA, pinned = [], recipe: extra = {} }:
	{ plat?: Platform; status?: RankingPage["status"]; keep?: number; locationId?: string | null; pinned?: Pin[]; recipe?: Partial<Recipe> } = {},
): RankingPage {
	const slug = path.split("/").pop()!;
	return {
		path, country: "in", hub: plat === "IG" ? "instagram-influencers" : "youtubers", slug, kind: "category",
		keyword: `${slug} test`, title: `${slug} title`, meta: `${slug} meta`, heading: `${slug} heading`, status,
		recipe: recipe({ plat, locationId, creatorsPerPage: keep, ...extra }), pinned, approved: [],
	};
}

export function profile(handle: string, followers: number, rate: number | null, plat: Platform = "IG", extra: Partial<Profile> = {}): Profile {
	return {
		platform_username: handle, external_id: `id-${handle}`, full_name: handle[0].toUpperCase() + handle.slice(1),
		url: `https://x/${handle}`, image_url: `https://img/${handle}`, is_verified: false, engagement_rate: rate,
		average_likes: 100, [plat === "YT" ? "subscriber_count" : "follower_count"]: followers, ...extra,
	};
}

export type Response = Profile[] | Error | (Error | Profile)[];

/** Like the backend: only the band's follower range, from offset, at most limit. */
export function fakeJob() {
	const job = {
		responses: {} as Record<string, Response>,
		people: {} as Record<string, Profile>,
		searched: [] as string[],
		requests: [] as SearchRequest[],
		lookedUp: [] as string[],
		slept: [] as number[],
		photos: [] as string[][],
		rebuilds: 0,
		searcher: undefined as unknown as Searcher,
		deps: undefined as unknown as Deps,
	};
	job.searcher = {
		searches: 0,
		sleep: async (ms) => void job.slept.push(ms),
		search: async (path, request) => {
			if (request.creator_lookalikes) {
				job.lookedUp.push(request.creator_lookalikes);
				const found = job.people[request.creator_lookalikes];
				return { data: found ? [found] : [], totalResults: null };
			}
			job.searched.push(path);
			job.requests.push(request);
			const response = job.responses[path];
			if (response instanceof Error) throw response;
			if (Array.isArray(response) && response[0] instanceof Error) throw response.shift();
			const band = request.follower_count;
			const count = (p: Profile) => p.subscriber_count ?? p.follower_count ?? 0;
			const matching = ((response ?? []) as Profile[]).filter(
				(p) => !band || ((band.min == null || count(p) >= band.min) && (band.max == null || count(p) <= band.max)),
			);
			return { data: matching.slice(request.offset, request.offset + request.limit), totalResults: matching.length * 7 };
		},
	};
	job.deps = {
		searcher: job.searcher,
		copyPhotos: async (plat, creators) => {
			job.photos.push(creators.map((c) => c.handle));
			for (const c of creators) c.photo_url = `https://photos/${plat}/${c.handle}.jpg`;
			return creators.length;
		},
	};
	return job;
}

export function searchError(status: number): SearchError {
	return new SearchError(status, `HTTP ${status}`);
}

export function memoryStore(initial?: Snapshot) {
	const files = new Map<string, string>();
	if (initial) files.set("snapshot.json", JSON.stringify(initial));
	const store: Store & { files: Map<string, string>; snapshot(): Snapshot } = {
		files,
		snapshot: () => JSON.parse(files.get("snapshot.json")!),
		async getSnapshot() {
			const text = files.get("snapshot.json");
			return text ? JSON.parse(text) : null;
		},
		async putSnapshot(snapshot, datedKey) {
			files.set(datedKey, JSON.stringify(snapshot));
			files.set("snapshot.json", JSON.stringify(snapshot));
		},
		async putRun(key, run) {
			files.set(key, JSON.stringify(run));
		},
	};
	return store;
}

export const handles = (creators: { handle: string }[] | undefined) => (creators ?? []).map((c) => c.handle);
