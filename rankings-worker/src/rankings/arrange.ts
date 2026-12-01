/** Placing creators on a page: pins at their spots, the best of the rest around them, a bench behind. */

import { averageEngagement } from "./recipe.ts";
import { average, handleKey, round2 } from "./ranking.ts";
import type { Creator, RankingPage, SnapshotPage } from "./types.ts";

/** Creators kept beside a page for when one on it is unpinned or removed. */
export const BENCH_SIZE = 5;

/**
 * The page's creators and its bench. Each pinned creator takes their spot;
 * the candidates, best first, fill the rest up to `keep`. A pin past the end
 * still goes on, so a pin is never dropped.
 */
export function arrange(candidates: Creator[], pins: [number, Creator][], keep: number): [Creator[], Creator[]] {
	const pinned = new Set(pins.map(([, c]) => handleKey(c)));
	const others = candidates.filter((c) => !pinned.has(handleKey(c)));
	for (const c of others) {
		delete c.pinned;
		delete c.pin_position;
	}
	const waiting = [...pins].sort((a, b) => a[0] - b[0]);
	const final: Creator[] = [];
	while (waiting.length || (others.length && final.length < keep)) {
		const spot = final.length + 1;
		if (waiting.length && (waiting[0][0] <= spot || !others.length || final.length >= keep)) {
			const [position, creator] = waiting.shift()!;
			creator.pinned = true;
			creator.pin_position = position;
			final.push(creator);
		} else {
			final.push(others.shift()!);
		}
	}
	final.forEach((c, i) => (c.rank = i + 1));
	for (const c of others) c.rank = null;
	return [final, others.slice(0, BENCH_SIZE)];
}

/** Redo a snapshot page's numbers and quality gate from its creators. */
export function restat(entry: SnapshotPage): void {
	const creators = entry.creators ?? [];
	const stats = (entry.stats ??= {});
	const want = stats.wanted || creators.length;
	const rates = creators.map((c) => c.engagement_rate).filter((r): r is number => r != null);
	const tierSplit: Record<string, number> = {};
	for (const c of creators) tierSplit[String(c.tier)] = (tierSplit[String(c.tier)] ?? 0) + 1;
	Object.assign(stats, {
		kept: creators.length,
		wanted: want,
		average_engagement: rates.length ? round2(average(rates)) : null,
		tier_split: tierSplit,
	});
	entry.passed = creators.length >= want;
	entry.fail_reason = entry.passed ? null : `${creators.length} of ${want} creators`;
}

/** The pins already on a page and its bench, as arrange takes them. */
export function placedPins(pool: Creator[]): [number, Creator][] {
	return pool.filter((c) => c.pinned && c.pin_position).map((c) => [c.pin_position!, c]);
}

/**
 * Re-place a snapshot page after its pins change, with no search: `add` is a
 * newly pinned creator, `drop` a handle taken off the page. Positions come
 * from the page's pins.
 */
export function rearrange(entry: SnapshotPage, page: RankingPage, { add, drop }: { add?: Creator; drop?: string } = {}): void {
	const gone = new Set<string>(drop ? [drop.toLowerCase()] : []);
	if (add) gone.add(handleKey(add));
	const pool = [...(entry.creators ?? []), ...(entry.bench ?? [])].filter((c) => !gone.has(handleKey(c)));
	const positions = new Map(page.pinned.map((p) => [p.handle, p.position]));
	const pins: [number, Creator][] = pool.filter((c) => positions.has(handleKey(c))).map((c) => [positions.get(handleKey(c))!, c]);
	if (add && positions.has(handleKey(add))) pins.push([positions.get(handleKey(add))!, add]);
	const candidates = pool.filter((c) => !positions.has(handleKey(c)));
	const want = entry.stats?.wanted || page.recipe.creatorsPerPage;
	[entry.creators, entry.bench] = arrange(candidates, pins, want);
	restat(entry);
}

/** Why a hand-placed creator would not have made the page on their own. */
export function pinWarnings(page: RankingPage, creator: Creator): string[] {
	const warnings: string[] = [];
	const r = page.recipe;
	const followers = creator.followers;
	if (
		followers != null &&
		((r.minFollowers != null && followers < r.minFollowers) || (r.maxFollowers != null && followers > r.maxFollowers))
	) {
		warnings.push("Outside the page's follower range");
	}
	const rate = creator.engagement_rate;
	if (rate == null) warnings.push("No engagement figure");
	else if (rate < averageEngagement(r.plat, followers)) warnings.push("Engagement below average for their size");
	return warnings;
}
