/** Who makes a page and in what order: the benchmark, the rank score and the quality gate. */

import { averageEngagement, indexed, onSite, pageUrl, tierFor } from "./recipe.ts";
import type { Creator, Platform, Profile, RankingPage, SnapshotPage } from "./types.ts";

/** Rounded to 2 places like Python's round(): an exact tie (x.xx5, only possible for eighths) goes to the even digit. */
export function round2(value: number): number {
	const eighths = value * 8;
	if (Number.isInteger(eighths) && Math.abs(eighths) % 2 === 1) {
		const cents = Math.floor(value * 100);
		return (cents % 2 === 0 ? cents : cents + 1) / 100;
	}
	return Number(value.toFixed(2));
}

/** The average of some numbers, added with Neumaier's compensation (as Python's sum does), so a .xx5 rounds the same way. */
export function average(values: number[]): number {
	let sum = 0;
	let carry = 0;
	for (const v of values) {
		const t = sum + v;
		carry += Math.abs(sum) >= Math.abs(v) ? sum - t + v : v - t + sum;
		sum = t;
	}
	return (sum + carry) / values.length;
}

export function handleKey(creator: { handle?: string | null }): string {
	return String(creator.handle ?? "").trim().replace(/^@+/, "").toLowerCase();
}

/** What a page shows for one creator. The backend has already left out contact details, gender and age. */
export function creatorEntry(profile: Profile, plat: Platform): Creator {
	let followers = plat === "YT" ? profile.subscriber_count : profile.follower_count;
	if (followers == null) followers = plat === "YT" ? profile.follower_count : profile.subscriber_count;
	const rate = profile.engagement_rate;
	const location = profile.creator_location;
	return {
		handle: String(profile.platform_username ?? ""),
		external_id: profile.external_id ?? null,
		name: profile.full_name ?? null,
		url: profile.url ?? null,
		image_url: profile.image_url ?? null,
		// Our own copy of the photo, set by copyPhotos; the platform link above expires.
		photo_url: null,
		is_verified: Boolean(profile.is_verified),
		followers: followers ?? null,
		// InsightIQ returns a fraction (0.0242); the page shows a percentage.
		engagement_rate: rate != null ? round2(rate * 100) : null,
		average_likes: profile.average_likes ?? null,
		average_views: profile.average_views ?? null,
		tier: tierFor(followers),
		location:
			location && typeof location === "object" && Object.keys(location).length
				? { city: location.city ?? null, state: location.state ?? null, country: location.country ?? null }
				: null,
		language: profile.language ?? null,
		// Share of the audience in the page's audience interest (%), when it has one.
		audience_interest: profile.audience_interest_percent ?? null,
	};
}

/**
 * How high a creator sits: sqrt(followers) x audience interest % x
 * sqrt(engagement / the average for their size). The square roots stop any
 * one of the three from swamping the others. Without an audience interest
 * the middle term drops out.
 */
export function rankScore(entry: Creator, plat: Platform): number {
	const followers = entry.followers ?? 0;
	let score = Math.sqrt(followers);
	if (entry.audience_interest != null) score *= entry.audience_interest;
	const rate = entry.engagement_rate;
	const average = averageEngagement(plat, followers);
	if (rate != null && average) score *= Math.sqrt(rate / average);
	return score;
}

/** Above the app's average engagement for the creator's own tier. */
export function beatsBenchmark(entry: Creator, plat: Platform): boolean {
	const rate = entry.engagement_rate;
	return rate != null && rate >= averageEngagement(plat, entry.followers);
}

export function byScore(plat: Platform): (a: Creator, b: Creator) => number {
	return (a, b) => rankScore(b, plat) - rankScore(a, plat);
}

/**
 * Every creator the search returned, with `kept` and `rank` set on the ones
 * that beat their benchmark, best score first, top `keep`. Removed creators
 * are never kept.
 */
export function rankCreators(profiles: Profile[], plat: Platform, keep: number, removed: Set<string> = new Set()): Creator[] {
	const entries = profiles.filter((p) => p.platform_username).map((p) => creatorEntry(p, plat));
	for (const entry of entries) {
		entry.kept = false;
		entry.rank = null;
	}
	const passing = entries
		.filter((e) => beatsBenchmark(e, plat) && !removed.has(removalKey(plat, e.handle)))
		.sort(byScore(plat));
	passing.slice(0, keep).forEach((entry, i) => {
		entry.kept = true;
		entry.rank = i + 1;
	});
	return entries;
}

export function removalKey(plat: string, handle: string): string {
	return `${plat}:${handle.trim().replace(/^@+/, "").toLowerCase()}`;
}

/** The page's copy and publishing flags, as the snapshot carries them. Refreshed on every run, so an edit needs no search. */
export function pageCopy(page: RankingPage): SnapshotPage {
	return {
		path: page.path,
		hub: page.hub,
		kind: page.kind,
		keyword: page.keyword,
		title: page.title,
		meta: page.meta,
		heading: page.heading,
		url: pageUrl(page),
		plat: page.recipe.plat,
		published: onSite(page),
		indexed: indexed(page),
	};
}

function withoutKept(creator: Creator): Creator {
	const { kept: _kept, ...rest } = creator;
	return rest;
}

/**
 * The page's snapshot entry: copy, the creators kept, and its stats. Fewer
 * creators than the page wants fails the quality gate; the site then keeps
 * the page out of Google.
 */
export function pageEntry(
	page: RankingPage,
	entries: Creator[],
	search: { searchId: string | null; totalResults: number | null },
	refreshedAt: string,
): SnapshotPage {
	const kept = entries.filter((e) => e.kept).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
	const want = page.recipe.creatorsPerPage;
	const rates = kept.map((e) => e.engagement_rate).filter((r): r is number => r != null);
	const tierSplit: Record<string, number> = {};
	for (const e of kept) tierSplit[String(e.tier)] = (tierSplit[String(e.tier)] ?? 0) + 1;
	const passed = kept.length >= want;
	return {
		...pageCopy(page),
		refreshed_at: refreshedAt,
		search_id: search.searchId,
		passed,
		fail_reason: passed ? null : `${kept.length} of ${want} creators`,
		stats: {
			total_results: search.totalResults,
			found: entries.length,
			kept: kept.length,
			wanted: want,
			average_engagement: rates.length ? round2(average(rates)) : null,
			tier_split: tierSplit,
		},
		creators: kept.map(withoutKept),
	};
}

export { withoutKept };
