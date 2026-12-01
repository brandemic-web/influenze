/** Follower tiers, engagement benchmarks, and a page's recipe as search requests. */

import type { Platform, RankingPage, Recipe, TierName } from "./types.ts";

export const SITE_ORIGIN = "https://influenze.ai";

/** Lowest first. Same bounds as the app's Follower Metrics filter. */
export const TIERS: readonly (readonly [TierName, number, number | null])[] = [
	["nano", 1_000, 10_000],
	["micro", 10_000, 50_000],
	["mid_tier", 50_000, 100_000],
	["macro", 100_000, 1_000_000],
	["mega", 1_000_000, null],
];

/** The app's "average" engagement (%) per platform and tier. A creator makes a page only above their own tier's number. */
export const ENGAGEMENT_AVERAGE: Record<Platform, Record<TierName, number>> = {
	IG: { nano: 2.42, micro: 0.98, mid_tier: 0.88, macro: 1.01, mega: 1.15 },
	YT: { nano: 1.12, micro: 0.44, mid_tier: 0.28, macro: 0.21, mega: 0.16 },
};

/** The tier a count falls in. Below nano counts as nano. */
export function tierFor(count: number | null | undefined): TierName {
	let tier: TierName = "nano";
	for (const [name, low] of TIERS) {
		if (count != null && count >= low) tier = name;
	}
	return tier;
}

/** The benchmark a creator with this many followers must beat. */
export function averageEngagement(plat: Platform, count: number | null | undefined): number {
	return ENGAGEMENT_AVERAGE[plat][tierFor(count)];
}

export function pageUrl(page: RankingPage): string {
	return `${SITE_ORIGIN}/${page.path}/`;
}

/** Published, indexed or not: the site builds it. */
export function onSite(page: RankingPage): boolean {
	return page.status === "active" || page.status === "out_of_google";
}

/** Published and open to Google. */
export function indexed(page: RankingPage): boolean {
	return page.status === "active";
}

/** Published page with a resolved location: a refresh can run it. */
export function searchable(page: RankingPage): boolean {
	return onSite(page) && Boolean(page.recipe.locationId);
}

export interface SearchBand {
	tier: TierName;
	minFollowers: number;
	maxFollowers: number | null;
	engagementFloor: number;
}

/**
 * The tiers a page searches, biggest first. InsightIQ takes one engagement
 * floor per search, so each tier is its own search with its own average as
 * the floor. A tier page has one band; a follower range keeps only the tiers
 * it covers. A floor on the recipe applies where it is above a tier's average.
 */
export function searchBands(recipe: Recipe): SearchBand[] {
	const bands: SearchBand[] = [];
	for (const [name, low, high] of [...TIERS].reverse()) {
		if (recipe.tier && name !== recipe.tier) continue;
		const lo = Math.max(low, recipe.minFollowers ?? 0);
		let hi = high !== null ? high - 1 : null;
		if (recipe.maxFollowers != null) hi = hi === null ? recipe.maxFollowers : Math.min(hi, recipe.maxFollowers);
		if (hi !== null && hi < lo) continue;
		bands.push({
			tier: name,
			minFollowers: lo,
			maxFollowers: hi,
			engagementFloor: Math.max(recipe.engagementFloor, ENGAGEMENT_AVERAGE[recipe.plat][name]),
		});
	}
	return bands;
}

/** The backend's search body (`search` in POST /website/rankings/search). */
export interface SearchRequest {
	plat: Platform;
	sort_by: { field: string; order: "DESCENDING" | "ASCENDING" };
	limit: number;
	offset: number;
	creator_locations?: string[];
	creator_interests?: string[];
	topic_relevance?: { name: string[] };
	creator_language?: string;
	follower_count?: { min: number | null; max: number | null };
	engagement_rate?: { percentage_value: string };
	audience_locations?: { location_id: string; percentage_value: number }[];
	audience_interests?: { value: string; percentage_value: string }[];
	is_verified?: boolean;
	platform_account_type?: string;
	exclude_private_profiles?: boolean;
	creator_lookalikes?: string;
}

/** Python's str() of a float, so the floor reads "1.0", not "1". */
function floatText(value: number): string {
	return Number.isInteger(value) ? `${value}.0` : String(value);
}

/**
 * The page's recipe as one search, for one band (a refresh) or as stored.
 * Followers high to low; the backend swaps in subscribers for YouTube.
 * Throws for a page with no InsightIQ location id.
 */
export function searchRequest(
	page: RankingPage,
	band?: SearchBand,
	{ limit, offset = 0 }: { limit?: number; offset?: number } = {},
): SearchRequest {
	const r = page.recipe;
	if (!r.locationId) throw new Error(`${page.path} has no InsightIQ location id for ${r.location}`);

	let followerCount: SearchRequest["follower_count"];
	let floor = r.engagementFloor;
	if (band) {
		followerCount = { min: band.minFollowers, max: band.maxFollowers };
		floor = band.engagementFloor;
	} else if (r.minFollowers != null || r.maxFollowers != null) {
		followerCount = { min: r.minFollowers, max: r.maxFollowers };
	}

	const request: SearchRequest = {
		plat: r.plat,
		// With an audience interest, InsightIQ returns the most interested audiences first; rankCreators orders the page.
		sort_by: { field: r.audienceInterest ? "AUDIENCE_INTERESTS" : "FOLLOWER_COUNT", order: "DESCENDING" },
		limit: limit || r.creatorsPerPage,
		offset,
		creator_locations: [r.locationId],
		engagement_rate: { percentage_value: floatText(floor) },
		exclude_private_profiles: true,
	};
	if (r.interest) request.creator_interests = [r.interest];
	if (r.topic) request.topic_relevance = { name: [r.topic] };
	if (r.language) request.creator_language = r.language;
	if (followerCount) request.follower_count = followerCount;
	if (r.audienceLocationId) {
		request.audience_locations = [{ location_id: r.audienceLocationId, percentage_value: r.audienceLocationPercent }];
	}
	if (r.audienceInterest) {
		request.audience_interests = [{ value: r.audienceInterest, percentage_value: floatText(r.audienceInterestPercent) }];
	}
	if (r.verified) request.is_verified = true;
	if (r.accountType) request.platform_account_type = r.accountType;
	return request;
}

/** A one-result lookalike search on a handle: InsightIQ returns that creator first. */
export function lookupRequest(plat: Platform, handle: string): SearchRequest {
	return { plat, sort_by: { field: "CREATOR_LOOKALIKES", order: "DESCENDING" }, limit: 1, offset: 0, creator_lookalikes: handle };
}
