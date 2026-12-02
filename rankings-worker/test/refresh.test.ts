import assert from "node:assert/strict";
import { test } from "node:test";

import { dropFromEntry } from "../src/rankings/removals.ts";
import { creatorEntry } from "../src/rankings/ranking.ts";
import { refillPage, refreshPages, RunError, SNAPSHOTS_PREFIX, syncPage, TIER_DONE } from "../src/rankings/refresh.ts";
import type { RankingPage, Removal, Snapshot, SnapshotPage } from "../src/rankings/types.ts";
import { fakeJob, handles, memoryStore, page, profile, searchError } from "./helpers.ts";

const FITNESS = "in/instagram-influencers/fitness";
const FOOD = "in/instagram-influencers/food";
const removal = (handle: string, page: string | null = null): Removal => ({ plat: "IG", handle, reason: "", page });
const unique = (items: string[]) => [...new Set(items)];

function run(job: ReturnType<typeof fakeJob>, store: ReturnType<typeof memoryStore>, pages: RankingPage[], removals: Removal[] = [], options: { onlyPages?: string[]; rebuild?: boolean } = {}) {
	return refreshPages(job.deps, store, pages, removals, {
		maxCreators: 100,
		onlyPages: options.onlyPages,
		rebuild: options.rebuild === false ? undefined : async () => (job.rebuilds++, true),
	});
}

test("a full run writes the snapshot, its dated copy and run history, and rebuilds", async () => {
	const job = fakeJob();
	const store = memoryStore();
	const pages = [page(FITNESS), page(FOOD), page("in/instagram-influencers/paused", { status: "hold" }), page("in/youtubers/tech", { plat: "YT" })];
	job.responses = {
		[FITNESS]: [profile("a", 200_000, 0.02), profile("b", 20_000, 0.02), profile("c", 5_000, 0.03), profile("d", 5_000, 0.001)],
		[FOOD]: [profile("e", 20_000, 0.02)],
		"in/youtubers/tech": [profile("y1", 2_000_000, 0.002, "YT"), profile("y2", 20_000, 0.005, "YT"), profile("y3", 1_000, 0.02, "YT")],
	};

	const summary = await run(job, store, pages);

	assert.deepEqual(unique(job.searched), [FITNESS, FOOD, "in/youtubers/tech"]);
	assert.equal(summary.pages_run, 3);
	assert.equal(summary.pages_passed, 2);
	assert.equal(summary.pages_failed, 1);
	assert.equal(summary.creators_found, 7); // each tier asked only for what was missing
	assert.equal(summary.creators_kept, 7);
	assert.equal(summary.rebuild_triggered, true);
	assert.equal(job.rebuilds, 1);
	assert.ok(summary.snapshot_path!.startsWith(SNAPSHOTS_PREFIX));
	assert.deepEqual(summary.results.find((r) => r.path === FOOD), {
		path: FOOD, passed: false, found: 1, kept: 1, total_results: 7, fail_reason: "1 of 3 creators",
	});

	const snap = store.snapshot();
	assert.equal(snap.refresh_id, summary.refresh_id);
	assert.deepEqual(snap.pages.map((p) => p.path), [FITNESS, FOOD, "in/youtubers/tech"]);
	const fitness = snap.pages[0];
	assert.equal(fitness.passed, true);
	assert.equal(fitness.title, "fitness title");
	assert.equal(fitness.url, "https://influenze.ai/in/instagram-influencers/fitness/");
	assert.deepEqual(handles(fitness.creators), ["a", "b", "c"]);
	assert.equal(fitness.creators![0].rank, 1);
	assert.equal("kept" in fitness.creators![0], false);
	assert.equal(fitness.creators![0].photo_url, "https://photos/IG/a.jpg");
	assert.equal(summary.photos_copied, 7);
	assert.deepEqual(job.photos[0], ["a", "b", "c"]); // only kept creators get a photo
	assert.deepEqual(fitness.stats, { total_results: 28, found: 3, kept: 3, wanted: 3, average_engagement: 2.33, tier_split: { macro: 1, micro: 1, nano: 1 } });
	assert.equal(fitness.published, true);
	assert.equal(fitness.indexed, true);
	assert.deepEqual(JSON.parse(store.files.get(summary.snapshot_path!)!), snap);

	const history = JSON.parse(store.files.get(`runs/${summary.refresh_id}.json`)!);
	assert.equal(history.pages_run, 3);
	assert.deepEqual(history.only_pages, []);
	assert.deepEqual(history.creators[FITNESS].map((c: { handle: string; kept: boolean; rank: number }) => [c.handle, c.kept, c.rank]), [["a", true, 1], ["b", true, 2], ["c", true, 3]]);
	assert.deepEqual(new Set(job.slept), new Set([400])); // the spacing between searches
});

test("a partial run merges and drops held pages", async () => {
	const job = fakeJob();
	const store = memoryStore();
	const pages = [page(FITNESS), page(FOOD), page("in/instagram-influencers/old")];
	for (const p of pages) job.responses[p.path] = [0, 1, 2].map((i) => profile(`${p.slug}${i}`, 50_000 * (i + 1), 0.03));
	const first = await run(job, store, pages);
	assert.equal(first.pages_passed, 3);

	// A title edit, "old" put on hold, then only "food" refreshed.
	pages[1].title = "Better food title";
	pages[2].status = "hold";
	job.searched.length = 0;
	job.responses[FOOD] = [profile("fresh", 900_000, 0.05)];
	const second = await run(job, store, pages, [], { onlyPages: [FOOD], rebuild: false });

	assert.deepEqual(unique(job.searched), [FOOD]);
	assert.equal(second.pages_run, 1);
	assert.equal(second.rebuild_triggered, false);
	assert.equal(job.rebuilds, 1);
	const snap = store.snapshot();
	// "old" keeps its creators but is unpublished, so publishing it again needs no search.
	assert.deepEqual(snap.pages.map((p) => p.path), [FITNESS, FOOD, "in/instagram-influencers/old"]);
	assert.equal(snap.pages[2].published, false);
	assert.equal(snap.pages[2].indexed, false);
	const food = snap.pages[1];
	assert.equal(food.title, "Better food title");
	assert.deepEqual(handles(food.creators), ["fresh"]);
	assert.equal(food.passed, false);
	assert.equal(snap.pages[0].refreshed_at, JSON.parse(store.files.get(first.snapshot_path!)!).refreshed_at);
});

test("a failed search keeps the old creators", async () => {
	const job = fakeJob();
	const store = memoryStore();
	const pages = [page(FITNESS), page(FOOD)];
	for (const p of pages) job.responses[p.path] = [0, 1, 2].map((i) => profile(`${p.slug}${i}`, 50_000, 0.03));
	await run(job, store, pages);

	job.responses[FOOD] = searchError(500);
	job.responses[FITNESS] = [profile("new", 50_000, 0.03)];
	const summary = await run(job, store, pages);

	const food = summary.results.find((r) => r.path === FOOD)!;
	assert.equal(food.error, "search failed (500)");
	assert.equal(food.passed, false);
	const snap = store.snapshot();
	assert.deepEqual(handles(snap.pages[1].creators), ["food0", "food1", "food2"]);
	assert.equal(snap.pages[1].passed, true);
});

test("the rate limit is waited out", async () => {
	const job = fakeJob();
	const store = memoryStore();
	job.responses[FITNESS] = [searchError(429), searchError(429), profile("a", 50_000, 0.03)];
	const summary = await run(job, store, [page(FITNESS)]);
	assert.equal(summary.results[0].found, 1);
	assert.deepEqual(job.slept.filter((ms) => ms !== 400), [2000, 4000]);
});

test("when nothing ran there is no snapshot and no rebuild", async () => {
	const job = fakeJob();
	const store = memoryStore();
	const summary = await run(job, store, [page(FITNESS, { locationId: null }), page("in/instagram-influencers/x", { status: "hold" })]);
	assert.deepEqual(summary.results, [{ path: FITNESS, passed: false, found: 0, kept: 0, error: "no InsightIQ location id" }]);
	assert.equal(summary.snapshot_path, null);
	assert.equal(summary.rebuild_triggered, false);
	assert.equal(store.files.has("snapshot.json"), false);
	assert.deepEqual(job.searched, []);
});

test("the spend cap stops a run before any search", async () => {
	const job = fakeJob();
	const pages = [0, 1, 2, 3].map((i) => page(`in/instagram-influencers/p${i}`, { keep: 30 }));
	await assert.rejects(run(job, memoryStore(), pages), (err: RunError) => err.status === 400 && err.message.includes("120 creators"));
	assert.deepEqual(job.searched, []);
});

test("an unknown page is a 404", async () => {
	const job = fakeJob();
	await assert.rejects(run(job, memoryStore(), [page(FITNESS)], [], { onlyPages: ["in/instagram-influencers/nope"] }), (err: RunError) => err.status === 404);
});

test("removed creators are skipped, and dropped from pages that didn't run", async () => {
	const job = fakeJob();
	const store = memoryStore();
	const pages = [page(FITNESS), page(FOOD)];
	for (const p of pages) job.responses[p.path] = [0, 1, 2, 3].map((i) => profile(`${p.slug}${i}`, 50_000 * (i + 1), 0.03));
	await run(job, store, pages);

	// food1 asks to be removed; then only fitness is refreshed, which also returned food1.
	job.responses[FITNESS] = [profile("food1", 900_000, 0.05), profile("n1", 60_000, 0.03), profile("n2", 55_000, 0.03), profile("n3", 51_000, 0.03)];
	await run(job, store, pages, [removal("Food1")], { onlyPages: [FITNESS] });

	const [fitness, food] = store.snapshot().pages;
	assert.deepEqual(handles(fitness.creators), ["n1", "n2", "n3"]);
	// No search ran for food, so it is one short until its next refresh.
	assert.deepEqual(food.creators!.map((c) => [c.handle, c.rank]), [["food3", 1], ["food2", 2]]);
	assert.equal(food.passed, false);
	assert.equal(food.fail_reason, "2 of 3 creators");
});

test("each tier is searched with its own floor until the page is full", async () => {
	const job = fakeJob();
	const store = memoryStore();
	job.responses[FITNESS] = [profile("mega1", 5_000_000, 0.02), profile("mega2", 3_000_000, 0.015), profile("macro1", 500_000, 0.02), profile("macro2", 300_000, 0.02)];
	const summary = await run(job, store, [page(FITNESS)]);
	const fitness = store.snapshot().pages[0];
	assert.deepEqual(handles(fitness.creators), ["mega1", "mega2", "macro1"]);
	assert.equal(fitness.passed, true);
	assert.equal(summary.creators_found, 3); // only what was needed was returned
	assert.deepEqual(job.requests.map((r) => [r.follower_count!.min, Number(r.engagement_rate!.percentage_value), r.limit]), [[1_000_000, 1.15, 3], [100_000, 1.01, 1]]);
});

test("pinned creators hold their spot through a refresh", async () => {
	const job = fakeJob();
	const pinned = page(FITNESS, { pinned: [{ handle: "star", position: 1 }, { handle: "gone_quiet", position: 3 }] });
	// The last snapshot still has gone_quiet; InsightIQ can't return them this time.
	const store = memoryStore({
		pages: [{ path: FITNESS, stats: { wanted: 3 }, creators: [{ handle: "gone_quiet", followers: 9, tier: "nano", photo_url: "https://photos/IG/old.jpg" }] }],
	});
	job.people = { star: profile("star", 3_000_000, 0.0005) }; // far below average: a pin is the editor's call
	job.responses[FITNESS] = [profile("a", 200_000, 0.02), profile("b", 150_000, 0.02), profile("c", 120_000, 0.02)];

	await run(job, store, [pinned]);

	const entry = store.snapshot().pages[0];
	assert.deepEqual(entry.creators!.map((x) => [x.handle, x.rank]), [["star", 1], ["a", 2], ["gone_quiet", 3]]);
	assert.equal(entry.creators![0].pinned, true);
	assert.equal(entry.creators![0].pin_position, 1);
	assert.equal(entry.creators![2].photo_url, "https://photos/IG/old.jpg"); // carried over, not fetched again
	assert.deepEqual(handles(entry.bench), ["b", "c"]);
	assert.equal(entry.passed, true);
	assert.equal(entry.stats!.kept, 3);
	assert.deepEqual(job.lookedUp, ["star", "gone_quiet"]);
});

test("searches leave out private profiles and remember where they stopped", async () => {
	const job = fakeJob();
	const store = memoryStore();
	job.responses[FITNESS] = [0, 1, 2, 3, 4].map((i) => profile(`m${i}`, 500_000 - i, 0.02));
	await run(job, store, [page(FITNESS, { keep: 2 })]);
	assert.ok(job.requests.every((r) => r.exclude_private_profiles === true));
	assert.deepEqual(store.snapshot().pages[0].next_offsets, { mega: TIER_DONE, macro: 2 });
});

test("a removal for one page is skipped there only", async () => {
	const job = fakeJob();
	const store = memoryStore();
	const pages = [page(FITNESS, { keep: 2 }), page(FOOD, { keep: 2 })];
	for (const p of pages) job.responses[p.path] = [profile("both", 900_000, 0.05), profile("x", 400_000, 0.02), profile("y", 300_000, 0.02)];
	await run(job, store, pages, [removal("both", FITNESS)]);
	const [fitness, food] = store.snapshot().pages;
	assert.deepEqual(handles(fitness.creators), ["x", "y"]);
	assert.deepEqual(handles(food.creators), ["both", "x"]);
});

test("a refill carries on from where the last search stopped", async () => {
	const job = fakeJob();
	const store = memoryStore();
	const p = page(FITNESS);
	job.responses[FITNESS] = [0, 1, 2, 3, 4, 5].map((i) => profile(`m${i}`, 500_000 - i * 50_000, 0.02));
	await run(job, store, [p]);
	const entry = store.snapshot().pages[0];
	assert.deepEqual(handles(entry.creators), ["m0", "m1", "m2"]);
	assert.equal(entry.next_offsets!.macro, 3);

	dropFromEntry(entry, new Set(["IG:m0", "IG:m2"]));
	job.requests.length = 0;
	job.searcher.searches = 0;
	const added = await refillPage(job.deps, p, entry, new Set(["IG:m0", "IG:m2", "IG:m4"]));
	assert.deepEqual(job.requests.map((r) => [r.offset, r.limit]), [[3, 2], [5, 1]]);
	assert.equal(added, 2);
	assert.equal(job.searcher.searches, 2);
	// m4 is removed, so the next result down takes its place; everyone placed by score.
	assert.deepEqual(handles(entry.creators), ["m1", "m3", "m5"]);
	assert.equal(entry.passed, true);
	assert.equal(entry.next_offsets!.macro, 6);
	assert.deepEqual(job.photos.at(-1), ["m3", "m5"]);
});

test("a refill needs no search when the page is full or out of results", async () => {
	const job = fakeJob();
	const p = page(FITNESS, { keep: 2 });
	const full: SnapshotPage = { path: FITNESS, stats: { wanted: 2 }, creators: [{ handle: "a" }, { handle: "b" }] };
	assert.equal(await refillPage(job.deps, p, full, new Set()), 0);
	const done = { mega: TIER_DONE, macro: TIER_DONE, mid_tier: TIER_DONE, micro: TIER_DONE, nano: TIER_DONE };
	const short: SnapshotPage = { path: FITNESS, stats: { wanted: 2 }, creators: [{ handle: "a" }], next_offsets: done };
	assert.equal(await refillPage(job.deps, p, short, new Set()), 0);
	assert.deepEqual(job.searched, []);
});

test("a refill of a page refreshed before offsets were kept starts past its creators", async () => {
	const job = fakeJob();
	const p = page(FITNESS);
	job.responses[FITNESS] = [0, 1, 2, 3, 4, 5].map((i) => profile(`m${i}`, 500_000 - i * 50_000, 0.02));
	const entry: SnapshotPage = {
		path: FITNESS, stats: { wanted: 3 }, bench: [],
		creators: [creatorEntry(profile("m1", 450_000, 0.02), "IG"), creatorEntry(profile("m2", 400_000, 0.02), "IG")],
	};
	const added = await refillPage(job.deps, p, entry, new Set(["IG:m0"]));
	// Two macro creators on the page, so the macro search starts at 2; m2 repeats and is skipped.
	assert.deepEqual(job.requests.filter((r) => r.follower_count!.min === 100_000).map((r) => [r.offset, r.limit]), [[2, 1], [3, 1]]);
	assert.equal(added, 1);
	assert.deepEqual(handles(entry.creators), ["m1", "m2", "m3"]);
});

// ------------------------------------------------------------ Studio edits --

async function refreshed(keep = 3, count = 8): Promise<{ job: ReturnType<typeof fakeJob>; p: RankingPage; entry: SnapshotPage }> {
	const job = fakeJob();
	const store = memoryStore();
	const p = page(FITNESS, { keep });
	job.responses[FITNESS] = Array.from({ length: count }, (_, i) => profile(`m${i}`, 900_000 - i * 50_000, 0.02));
	await run(job, store, [p]);
	job.requests.length = 0;
	job.searcher.searches = 0;
	return { job, p, entry: (store.snapshot() as Snapshot).pages[0] };
}

test("a removal in the Studio fills from the bench first, with no search", async () => {
	const { job, p, entry } = await refreshed();
	// A refresh asks only for what the page needs, so a bench comes from pins pushing creators down.
	entry.bench = [creatorEntry(profile("spare", 300_000, 0.02), "IG")];
	const result = await syncPage(job.deps, p, entry, [removal("m1", FITNESS)]);
	assert.deepEqual(handles(result.dropped), ["m1"]);
	assert.deepEqual(handles(entry.creators), ["m0", "m2", "spare"]);
	assert.equal(result.refilled, 0);
	assert.equal(result.short, 0);
	assert.equal(job.searcher.searches, 0);
});

test("a refill searches only for the gap and skips removed creators further down", async () => {
	const { job, p, entry } = await refreshed(3, 8);
	const gone = ["m0", "m1", "m2", "m3", "m4"].map((h) => removal(h, FITNESS));
	const result = await syncPage(job.deps, p, entry, gone);
	assert.deepEqual(handles(entry.creators), ["m5", "m6", "m7"]);
	assert.equal(result.refilled, 3);
	// m3 and m4 come back from the first search but are removed, so it looks 2 further.
	assert.deepEqual(job.requests.map((r) => [r.offset, r.limit]), [[3, 3], [6, 2]]);
});

test("pins added, moved and taken off in the Studio", async () => {
	const { job, p, entry } = await refreshed();
	job.people = { star: profile("star", 2_000_000, 0.03) };

	p.pinned = [{ handle: "star", position: 2 }, { handle: "m2", position: 1 }];
	let result = await syncPage(job.deps, p, entry, []);
	assert.deepEqual(handles(entry.creators), ["m2", "star", "m0"]);
	assert.deepEqual(result.pinned.sort(), ["m2", "star"]);
	assert.deepEqual(job.lookedUp, ["star"]); // m2 was already on the page: no lookup
	assert.deepEqual(job.photos.at(-1), ["star"]);

	p.pinned = [{ handle: "m2", position: 1 }];
	result = await syncPage(job.deps, p, entry, []);
	assert.deepEqual(result.unpinned, ["star"]);
	assert.deepEqual(handles(entry.creators), ["m2", "m0", "m1"]);
	assert.equal(job.searcher.searches, 1); // only the one lookup
});

test("a pin InsightIQ can't find is reported, not placed", async () => {
	const { job, p, entry } = await refreshed();
	p.pinned = [{ handle: "nobody", position: 1 }];
	const result = await syncPage(job.deps, p, entry, []);
	assert.deepEqual(result.notFound, ["nobody"]);
	assert.deepEqual(handles(entry.creators), ["m0", "m1", "m2"]);
});

test("a failed refill leaves the page short and says why", async () => {
	const { job, p, entry } = await refreshed(3, 3);
	job.responses[FITNESS] = searchError(502);
	const result = await syncPage(job.deps, p, entry, [removal("m0", FITNESS)]);
	assert.equal(result.short, 1);
	assert.match(result.refillError!, /failed \(502\)/);
});
