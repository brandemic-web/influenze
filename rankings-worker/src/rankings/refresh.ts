/**
 * Refresh and refill. A refresh runs each published page's recipe, keeps the
 * creators who beat their own tier's benchmark, places pins, and merges the
 * result into the snapshot the site builds from. A page whose search fails
 * keeps the creators it had. A refill fills the gaps on one page: from its
 * bench first, then one search for the rest, carrying on down the results
 * from where its last search stopped.
 *
 * refreshPage does one page, so the Workflow can run one page per step;
 * finishRun writes the snapshot once every page is done.
 */

import { arrange, placedPins, rearrange, restat } from "./arrange.ts";
import { searchable, onSite } from "./recipe.ts";
import { beatsBenchmark, byScore, creatorEntry, handleKey, pageCopy, pageEntry, rankCreators, removalKey, withoutKept } from "./ranking.ts";
import { applyRemovals, dropFromEntry, removedKeys } from "./removals.ts";
import { findCreator, SearchError, searchTiers, TIER_DONE, type Offsets, type Searcher } from "./search.ts";
import type { Creator, Platform, RankingPage, Removal, Snapshot, SnapshotPage } from "./types.ts";

export const SNAPSHOT_OBJECT = "snapshot.json";
export const SNAPSHOTS_PREFIX = "snapshots/";
export const RUNS_PREFIX = "runs/";
export const SNAPSHOT_VERSION = 1;

export interface Deps {
	searcher: Searcher;
	/** Copy photos and set photo_url; returns how many were copied. `done` is shared across a run. */
	copyPhotos: (plat: Platform, creators: Creator[], done: Set<string>) => Promise<number>;
}

export interface Store {
	getSnapshot(): Promise<Snapshot | null>;
	/** Write the snapshot the site reads and its dated copy. */
	putSnapshot(snapshot: Snapshot, datedKey: string): Promise<void>;
	putRun(key: string, run: unknown): Promise<void>;
}

export interface PageResult {
	path: string;
	passed: boolean;
	found: number;
	kept: number;
	total_results?: number | null;
	fail_reason?: string | null;
	error?: string;
}

export interface PageRun {
	result: PageResult;
	/** The new snapshot entry; none when the search failed. */
	entry?: SnapshotPage;
	/** Everyone the search found, kept or not, for the run history. */
	creators: Creator[];
	photos: number;
}

/** A run id: dated for people, plus a tail so two runs in one second never share a file. */
export function newRefreshId(now: Date, tail: string = crypto.randomUUID().replace(/-/g, "").slice(0, 6)): string {
	const p = (n: number) => String(n).padStart(2, "0");
	return `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}-${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}-${tail}`;
}

/**
 * The page's pinned creators with fresh numbers, by position. One InsightIQ
 * can't return this time keeps their last numbers; a removed one is skipped.
 */
async function pinnedEntries(deps: Deps, page: RankingPage, removed: Set<string>, previous?: SnapshotPage): Promise<[number, Creator][]> {
	const plat = page.recipe.plat;
	const earlier = new Map([...(previous?.creators ?? []), ...(previous?.bench ?? [])].map((c) => [handleKey(c), c]));
	const pins: [number, Creator][] = [];
	for (const pin of page.pinned) {
		if (removed.has(removalKey(plat, pin.handle))) continue;
		let creator: Creator | null = null;
		try {
			const profile = await findCreator(deps.searcher, plat, pin.handle, page.path);
			if (profile) creator = creatorEntry(profile, plat);
		} catch (err) {
			console.warn(`rankings refresh: ${page.path} pin @${pin.handle} lookup failed: ${err}`);
		}
		if (!creator && earlier.has(pin.handle)) creator = { ...earlier.get(pin.handle)! };
		if (!creator) {
			console.warn(`rankings refresh: ${page.path} pin @${pin.handle} not found, left off`);
			continue;
		}
		pins.push([pin.position, creator]);
	}
	return pins;
}

/** Refresh one page. Never throws for a failed search: the result carries the error and no entry. */
export async function refreshPage(
	deps: Deps,
	page: RankingPage,
	removals: Removal[],
	previous: SnapshotPage | undefined,
	refreshedAt: string,
	photosDone: Set<string> = new Set(),
): Promise<PageRun> {
	const result: PageResult = { path: page.path, passed: false, found: 0, kept: 0 };
	if (!page.recipe.locationId) return { result: { ...result, error: "no InsightIQ location id" }, creators: [], photos: 0 };
	const plat = page.recipe.plat;
	const want = page.recipe.creatorsPerPage;
	const removed = removedKeys(removals, page.path);

	let found: Awaited<ReturnType<typeof searchTiers>>;
	try {
		found = await searchTiers(deps.searcher, page, removed);
	} catch (err) {
		const status = err instanceof SearchError ? err.status : 500;
		console.error(`rankings refresh: ${page.path} failed: ${err}`);
		return { result: { ...result, error: `search failed (${status})` }, creators: [], photos: 0 };
	}

	const ranked = rankCreators(found.data, plat, want, removed);
	const pins = await pinnedEntries(deps, page, removed, previous);
	// Everyone who earned a spot, best first; pins take theirs and push the rest down.
	const candidates = ranked.filter((c) => c.kept || (beatsBenchmark(c, plat) && !removed.has(removalKey(plat, c.handle)))).sort(byScore(plat));
	const [placed, bench] = arrange(candidates, pins, want);
	const onPage = new Set(placed);
	for (const c of ranked) {
		c.kept = onPage.has(c);
		if (!c.kept) c.rank = null;
	}
	const pinned = pins.map(([, c]) => c);
	for (const c of pinned) c.kept = true;
	// A pin carried over from the last snapshot keeps its photo copy.
	const photos = await deps.copyPhotos(plat, [...placed, ...bench].filter((c) => !c.photo_url), photosDone);
	const entry = pageEntry(page, [...ranked, ...pinned], { searchId: null, totalResults: found.totalResults }, refreshedAt);
	entry.bench = bench.map(withoutKept);
	entry.next_offsets = found.offsets;
	return {
		result: {
			...result,
			passed: Boolean(entry.passed),
			found: entry.stats!.found!,
			kept: entry.stats!.kept!,
			total_results: entry.stats!.total_results,
			fail_reason: entry.fail_reason,
		},
		entry,
		creators: [...ranked, ...pinned].map((c) => ({ ...c })),
		photos,
	};
}

/**
 * The snapshot after a run: every page that has creators, with its latest
 * copy and flags. The site builds the published ones; an unpublished page
 * keeps its creators so publishing it again needs no search. Pages kept
 * from earlier runs drop anyone removed since.
 */
export function composeSnapshot(
	pages: RankingPage[],
	entries: Map<string, SnapshotPage>,
	removals: Removal[],
	refreshId: string,
	refreshedAt: string,
): Snapshot {
	const live = pages
		.filter((p) => entries.has(p.path))
		.map((p) => ({ ...entries.get(p.path)!, ...pageCopy(p) }))
		.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
	const snapshot: Snapshot = { pages: live };
	applyRemovals(snapshot, removals);
	return { version: SNAPSHOT_VERSION, refresh_id: refreshId, refreshed_at: refreshedAt, pages: snapshot.pages };
}

export function entriesOf(snapshot: Snapshot | null): Map<string, SnapshotPage> {
	return new Map((snapshot?.pages ?? []).filter((e) => e && e.path).map((e) => [e.path, e]));
}

export interface RunOptions {
	onlyPages?: string[];
	maxCreators: number;
	now?: Date;
	refreshId?: string;
	rebuild?: () => Promise<boolean>;
}

export class RunError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

/** The pages a run covers, after the spend cap. Throws RunError for an unknown page or a run over the cap. */
export function pagesToRun(pages: RankingPage[], onlyPages: string[] | undefined, maxCreators: number): RankingPage[] {
	const byPath = new Map(pages.map((p) => [p.path, p]));
	let toRun: RankingPage[];
	if (onlyPages) {
		const unknown = [...new Set(onlyPages.filter((p) => !byPath.has(p)))].sort();
		if (unknown.length) throw new RunError(404, `unknown pages: ${unknown.join(", ")}`);
		toRun = [...new Set(onlyPages)].map((p) => byPath.get(p)!);
	} else {
		toRun = pages.filter(onSite);
	}
	const budget = toRun.reduce((sum, p) => sum + p.recipe.creatorsPerPage, 0);
	if (budget > maxCreators) {
		throw new RunError(400, `refusing to ask InsightIQ for ${budget} creators; the cap is ${maxCreators} per run`);
	}
	return toRun;
}

/** Write the run's snapshot (when any page ran), its run history and ask the site to rebuild. Returns the run summary. */
export async function finishRun(
	store: Store,
	pages: RankingPage[],
	entries: Map<string, SnapshotPage>,
	removals: Removal[],
	runs: PageRun[],
	{ refreshId, startedAt, onlyPages, rebuild }: { refreshId: string; startedAt: string; onlyPages?: string[]; rebuild?: () => Promise<boolean> },
) {
	const ranAny = runs.some((r) => !r.result.error);
	let snapshotPath: string | null = null;
	if (ranAny) {
		snapshotPath = `${SNAPSHOTS_PREFIX}${refreshId}.json`;
		await store.putSnapshot(composeSnapshot(pages, entries, removals, refreshId, startedAt), snapshotPath);
	}
	const rebuildTriggered = ranAny && rebuild ? await rebuild() : false;
	const results = runs.map((r) => r.result);
	const summary = {
		refresh_id: refreshId,
		pages_run: results.length,
		pages_passed: results.filter((r) => r.passed).length,
		pages_failed: results.filter((r) => !r.passed).length,
		creators_found: results.reduce((s, r) => s + r.found, 0),
		creators_kept: results.reduce((s, r) => s + r.kept, 0),
		photos_copied: runs.reduce((s, r) => s + r.photos, 0),
		snapshot_path: snapshotPath,
		rebuild_triggered: rebuildTriggered,
		results,
	};
	await store.putRun(`${RUNS_PREFIX}${refreshId}.json`, {
		...summary,
		started_at: startedAt,
		finished_at: new Date().toISOString(),
		only_pages: onlyPages ?? [],
		// Everyone each search found, kept or dropped, so growth and spend can be worked out later.
		creators: Object.fromEntries(
			runs.filter((r) => r.creators.length).map((r) => [
				r.result.path,
				r.creators.map((c) => ({
					handle: c.handle,
					external_id: c.external_id ?? null,
					name: c.name ?? null,
					followers: c.followers ?? null,
					engagement_rate: c.engagement_rate ?? null,
					audience_interest: c.audience_interest ?? null,
					tier: c.tier ?? null,
					kept: Boolean(c.kept),
					rank: c.rank ?? null,
				})),
			]),
		),
	});
	return summary;
}

/** A whole refresh in one go: every published page (or `onlyPages`), then the snapshot. The Workflow does the same one page per step. */
export async function refreshPages(deps: Deps, store: Store, pages: RankingPage[], removals: Removal[], options: RunOptions) {
	const now = options.now ?? new Date();
	const refreshId = options.refreshId ?? newRefreshId(now);
	const startedAt = now.toISOString();
	const toRun = pagesToRun(pages, options.onlyPages, options.maxCreators);
	const entries = entriesOf(await store.getSnapshot());
	const photosDone = new Set<string>();
	const runs: PageRun[] = [];
	for (const page of toRun) {
		const run = await refreshPage(deps, page, removals, entries.get(page.path), startedAt, photosDone);
		if (run.entry) entries.set(page.path, run.entry);
		runs.push(run);
	}
	return finishRun(store, pages, entries, removals, runs, { refreshId, startedAt, onlyPages: options.onlyPages, rebuild: options.rebuild });
}

/**
 * Fill the gaps on a snapshot page, carrying on down the results from where
 * its last search stopped. Asks only for the number missing; skips removed
 * creators and anyone already on the page or its bench. Newcomers are
 * placed by score like everyone else; pins keep their spots. Returns how
 * many creators were added.
 */
export async function refillPage(deps: Deps, page: RankingPage, entry: SnapshotPage, removed: Set<string>): Promise<number> {
	const plat = page.recipe.plat;
	const want = entry.stats?.wanted || page.recipe.creatorsPerPage;
	const creators = entry.creators ?? [];
	const short = want - creators.length;
	if (short <= 0) return 0;
	const pool = [...creators, ...(entry.bench ?? [])];
	const have = new Set(pool.map(handleKey));
	let start: Offsets | undefined = entry.next_offsets;
	if (!start || !Object.keys(start).length) {
		// Refreshed before offsets were kept: each tier's search got at least as far as the creators it gave the page.
		start = {};
		for (const c of pool) if (!c.pinned && c.tier) start[c.tier] = (start[c.tier] ?? 0) + 1;
	}
	const found = await searchTiers(deps.searcher, page, removed, { want: short, start, skip: have });
	entry.next_offsets = found.offsets;
	const fresh = found.data
		.map((p) => creatorEntry(p, plat))
		.filter((c) => beatsBenchmark(c, plat) && !removed.has(removalKey(plat, c.handle)) && !have.has(c.handle.toLowerCase()));
	if (!fresh.length) return 0;
	await deps.copyPhotos(plat, fresh, new Set());
	const pins = placedPins(pool);
	const candidates = [...pool.filter((c) => !(c.pinned && c.pin_position)), ...fresh].sort(byScore(plat));
	[entry.creators, entry.bench] = arrange(candidates, pins, want);
	restat(entry);
	const placed = new Set([...entry.creators, ...entry.bench]);
	return fresh.filter((c) => placed.has(c)).length;
}

export interface SyncResult {
	dropped: Creator[];
	pinned: string[];
	unpinned: string[];
	notFound: string[];
	refilled: number;
	short: number;
	refillError: string | null;
}

/**
 * Bring one snapshot page in line with its Sanity document after an edit in
 * the Studio: drop removed creators, take off unpinned ones, place new and
 * moved pins (a new pin is looked up, about Rs 1.5), then refill any gap.
 */
export async function syncPage(deps: Deps, page: RankingPage, entry: SnapshotPage, removals: Removal[]): Promise<SyncResult> {
	const plat = page.recipe.plat;
	const removed = removedKeys(removals, page.path);
	const dropped = dropFromEntry(entry, removed);

	const wantedPins = new Set(page.pinned.map((p) => p.handle));
	const pool = () => [...(entry.creators ?? []), ...(entry.bench ?? [])];
	const unpinned = pool().filter((c) => c.pinned && !wantedPins.has(handleKey(c))).map(handleKey);
	for (const handle of unpinned) rearrange(entry, page, { drop: handle });

	// Pins as they stand before this edit, so a move or a new pin is reported once.
	const before = new Map(pool().filter((c) => c.pinned).map((c) => [handleKey(c), c.pin_position]));
	const pinned: string[] = [];
	const notFound: string[] = [];
	for (const pin of page.pinned) {
		if (removed.has(removalKey(plat, pin.handle)) || before.get(pin.handle) === pin.position) continue;
		if (!pool().some((c) => handleKey(c) === pin.handle)) {
			const profile = await findCreator(deps.searcher, plat, pin.handle, page.path);
			if (!profile) {
				notFound.push(pin.handle);
				continue;
			}
			const creator = creatorEntry(profile, plat);
			await deps.copyPhotos(plat, [creator], new Set());
			rearrange(entry, page, { add: creator });
		}
		pinned.push(pin.handle);
	}
	if (pinned.length) rearrange(entry, page);

	let refilled = 0;
	let refillError: string | null = null;
	if (searchable(page)) {
		try {
			refilled = await refillPage(deps, page, entry, removed);
		} catch (err) {
			refillError = `The search to fill the gaps failed (${err instanceof SearchError ? err.status : 500}). The page stays short until you try again or it refreshes.`;
		}
	}
	const want = entry.stats?.wanted || page.recipe.creatorsPerPage;
	return { dropped, pinned, unpinned, notFound, refilled, short: Math.max(want - (entry.creators ?? []).length, 0), refillError };
}

export { TIER_DONE };
