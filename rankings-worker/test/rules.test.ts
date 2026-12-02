import assert from "node:assert/strict";
import { test } from "node:test";

import { averageEngagement, searchBands, searchRequest, tierFor } from "../src/rankings/recipe.ts";
import { average, creatorEntry, rankCreators, rankScore, round2 } from "../src/rankings/ranking.ts";
import type { Creator } from "../src/rankings/types.ts";
import { page, profile, recipe } from "./helpers.ts";

test("tier for a follower count", () => {
	const cases: [number | null, string][] = [
		[null, "nano"], [0, "nano"], [999, "nano"], [1_000, "nano"], [9_999, "nano"], [10_000, "micro"], [49_999, "micro"],
		[50_000, "mid_tier"], [100_000, "macro"], [999_999, "macro"], [1_000_000, "mega"], [50_000_000, "mega"],
	];
	for (const [count, tier] of cases) assert.equal(tierFor(count), tier, String(count));
});

test("benchmarks match the app", () => {
	assert.equal(averageEngagement("IG", 25_000), 0.98);
	assert.equal(averageEngagement("YT", 2_000_000), 0.16);
});

test("search bands walk the tiers biggest first with their own floor", () => {
	const bands = (r: ReturnType<typeof recipe>) => searchBands(r).map((b) => [b.tier, b.minFollowers, b.maxFollowers, b.engagementFloor]);
	assert.deepEqual(bands(recipe({ engagementFloor: 0.88 })), [
		["mega", 1_000_000, null, 1.15], ["macro", 100_000, 999_999, 1.01], ["mid_tier", 50_000, 99_999, 0.88],
		["micro", 10_000, 49_999, 0.98], ["nano", 1_000, 9_999, 2.42],
	]);
	assert.deepEqual(bands(recipe({ plat: "YT", tier: "micro", engagementFloor: 0.1 })), [["micro", 10_000, 49_999, 0.44]]);
	// Only the tiers the range covers, clipped to it; a typed floor above a tier's average wins.
	assert.deepEqual(bands(recipe({ minFollowers: 60_000, maxFollowers: 200_000, engagementFloor: 1.5 })), [
		["macro", 100_000, 200_000, 1.5], ["mid_tier", 60_000, 99_999, 1.5],
	]);
});

test("search request for a city page", () => {
	const p = page("in/instagram-influencers/mumbai", { keep: 10, locationId: "loc-mumbai" });
	const request = searchRequest(p);
	assert.equal(request.plat, "IG");
	assert.equal(request.limit, 10);
	assert.deepEqual(request.creator_locations, ["loc-mumbai"]);
	assert.deepEqual(request.sort_by, { field: "FOLLOWER_COUNT", order: "DESCENDING" });
	assert.equal(request.engagement_rate?.percentage_value, "0.88");
	assert.equal(request.exclude_private_profiles, true);
	for (const key of ["creator_interests", "topic_relevance", "creator_language", "follower_count"] as const) assert.equal(request[key], undefined);
});

test("niche filters reach the search", () => {
	const p = page("in/instagram-influencers/beauty", {
		recipe: {
			interest: "Beauty & Cosmetics", topic: "skincare", language: "hi", minFollowers: 100_000, maxFollowers: 250_000,
			audienceLocationId: INDIA_ID, audienceInterest: "Beauty & Cosmetics", verified: true, accountType: "CREATOR", engagementFloor: 1,
		},
	});
	const request = searchRequest(p, searchBands(p.recipe)[0], { limit: 4, offset: 6 });
	assert.deepEqual(request, {
		plat: "IG",
		sort_by: { field: "AUDIENCE_INTERESTS", order: "DESCENDING" },
		limit: 4,
		offset: 6,
		creator_locations: ["loc-india"],
		engagement_rate: { percentage_value: "1.01" },
		exclude_private_profiles: true,
		creator_interests: ["Beauty & Cosmetics"],
		topic_relevance: { name: ["skincare"] },
		creator_language: "hi",
		follower_count: { min: 100_000, max: 250_000 },
		audience_locations: [{ location_id: INDIA_ID, percentage_value: 50 }],
		audience_interests: [{ value: "Beauty & Cosmetics", percentage_value: "20.0" }],
		is_verified: true,
		platform_account_type: "CREATOR",
	});
});
const INDIA_ID = "loc-in";

test("search request needs a location id", () => {
	assert.throws(() => searchRequest(page("in/instagram-influencers/x", { locationId: null })), /no InsightIQ location id/);
});

test("creator entry keeps the page's numbers", () => {
	const entry = creatorEntry(profile("fit_one", 25_000, 0.0123, "IG", { creator_location: { city: "Pune", country: "India" } }), "IG");
	assert.equal(entry.handle, "fit_one");
	assert.equal(entry.followers, 25_000);
	assert.equal(entry.engagement_rate, 1.23);
	assert.equal(entry.tier, "micro");
	assert.deepEqual(entry.location, { city: "Pune", state: null, country: "India" });
});

test("YouTube uses subscribers", () => {
	const entry = creatorEntry(profile("yt", 2_000_000, 0.002, "YT"), "YT");
	assert.equal(entry.followers, 2_000_000);
	assert.equal(entry.tier, "mega");
});

test("rank creators applies their own tier's benchmark, then sorts", () => {
	const ranked = rankCreators(
		[
			profile("micro_ok", 20_000, 0.01), // micro needs 0.98: passes
			profile("micro_low", 30_000, 0.0097), // fails
			profile("mega_ok", 1_500_000, 0.012), // mega needs 1.15: passes
			profile("nano_ok", 5_000, 0.03), // nano needs 2.42: passes, but the page holds 3
			profile("nano_low", 9_000, 0.02),
			profile("no_rate", 80_000, null),
			profile("macro_ok", 200_000, 0.015),
		],
		"IG",
		3,
	);
	const kept = ranked.filter((e) => e.kept).sort((a, b) => a.rank! - b.rank!).map((e) => [e.handle, e.rank]);
	assert.deepEqual(kept, [["mega_ok", 1], ["macro_ok", 2], ["micro_ok", 3]]);
	assert.deepEqual(new Set(ranked.filter((e) => !e.kept).map((e) => e.handle)), new Set(["micro_low", "nano_ok", "nano_low", "no_rate"]));
	assert.equal(ranked.length, 7);
});

test("rank score weighs followers, audience interest and engagement", () => {
	const c = (followers: number, interest: number | null, rate: number): Creator => ({ handle: "x", followers, audience_interest: interest, engagement_rate: rate });
	const bigGood = c(250_000, 65, 1.5);
	const smallGreat = c(100_000, 70, 1.5);
	const bigWeak = c(250_000, 40, 1.5);
	assert.ok(rankScore(bigGood, "IG") > rankScore(smallGreat, "IG"));
	assert.ok(rankScore(smallGreat, "IG") > rankScore(bigWeak, "IG"));
	// Far above the average for their size lifts the smaller creator past the bigger one.
	assert.ok(rankScore(c(100_000, 70, 4), "IG") > rankScore(bigGood, "IG"));
	assert.equal(rankScore(c(40_000, null, 0.98), "IG"), 200);
});

test("with an audience interest, creators are ordered by score", () => {
	const ranked = rankCreators(
		[
			profile("big_weak", 250_000, 0.02, "IG", { audience_interest_percent: 40 }),
			profile("small_great", 100_000, 0.02, "IG", { audience_interest_percent: 70 }),
			profile("big_good", 250_000, 0.02, "IG", { audience_interest_percent: 65 }),
		],
		"IG",
		3,
	).filter((e) => e.kept).sort((a, b) => a.rank! - b.rank!);
	assert.deepEqual(ranked.map((e) => e.handle), ["big_good", "small_great", "big_weak"]);
	assert.equal(ranked[0].audience_interest, 65);
});

test("numbers round the way the Python version did", () => {
	assert.equal(round2(3.625), 3.62); // an exact tie goes to the even digit
	assert.equal(round2(3.875), 3.88);
	assert.equal(round2(1.0049), 1);
	assert.equal(round2(0.0242 * 100), 2.42);
	// Plain adding gives 3.7949999999999995; Python's sum gives 3.7950000000000004.
	assert.equal(round2(average([3.2, 4.68, 5.71, 5.31, 2.06, 5.61, 4.54, 2.25, 2.97, 1.62])), 3.8);
});

test("stats become one Sanity document, a row per page", async () => {
	const { statsDocument } = await import("../src/rankings/stats.ts");
	const doc = statsDocument(
		{
			pages: {
				"in/youtubers/tech": { spend: null, signups: { signups: 1 }, traffic: null },
				"in/instagram-influencers/fitness": { spend: { cost_rs: 45 }, signups: null, traffic: null },
			},
			notes: ["Google Search Console numbers are unavailable right now"],
			traffic_days: 28,
		},
		new Date("2026-12-01T00:00:00Z"),
	);
	assert.equal(doc._id, "rankingStats");
	assert.equal(doc.updatedAt, "2026-12-01T00:00:00.000Z");
	assert.deepEqual(doc.pages.map((p) => [p._key, p.path]), [
		["in_instagram-influencers_fitness", "in/instagram-influencers/fitness"],
		["in_youtubers_tech", "in/youtubers/tech"],
	]);
	assert.equal(doc.trafficDays, 28);
});
