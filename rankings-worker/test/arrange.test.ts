import assert from "node:assert/strict";
import { test } from "node:test";

import { arrange, pinWarnings, rearrange } from "../src/rankings/arrange.ts";
import { dropFromEntry } from "../src/rankings/removals.ts";
import type { Creator, Pin, SnapshotPage } from "../src/rankings/types.ts";
import { handles, page } from "./helpers.ts";

const c = (handle: string, extra: Partial<Creator> = {}): Creator => ({ handle, tier: "micro", engagement_rate: 2, followers: 20_000, ...extra });
const fitness = (pinned: Pin[] = []) =>
	page("in/instagram-influencers/fitness-10k-25k", { pinned, recipe: { engagementFloor: 0.98, minFollowers: 10_000, maxFollowers: 25_000 } });

test("a pin takes its spot and pushes the rest to the bench", () => {
	const [final, bench] = arrange([c("a"), c("b"), c("c"), c("d")], [[2, c("star")]], 3);
	assert.deepEqual(handles(final), ["a", "star", "b"]);
	assert.deepEqual(final.map((x) => x.rank), [1, 2, 3]);
	assert.equal(final[1].pinned, true);
	assert.equal(final[1].pin_position, 2);
	assert.deepEqual(handles(bench), ["c", "d"]);
	assert.equal(bench[0].rank, null);
});

test("a pin past the end still goes on, and a pinned search result isn't doubled", () => {
	assert.deepEqual(handles(arrange([c("a"), c("star")], [[5, c("star")]], 3)[0]), ["a", "star"]);
	assert.deepEqual(handles(arrange([], [[1, c("x")], [1, c("y")]], 3)[0]), ["x", "y"]);
});

test("pinning and unpinning reuse the bench", () => {
	const entry: SnapshotPage = { path: "p", stats: { wanted: 3 }, creators: [c("a", { rank: 1 }), c("b", { rank: 2 }), c("c", { rank: 3 })], bench: [c("d")] };
	const p = fitness([{ handle: "star", position: 1 }]);
	rearrange(entry, p, { add: c("star") });
	assert.deepEqual(handles(entry.creators), ["star", "a", "b"]);
	assert.deepEqual(handles(entry.bench), ["c", "d"]);
	assert.equal(entry.passed, true);
	assert.equal(entry.stats!.kept, 3);

	p.pinned = [];
	rearrange(entry, p, { drop: "star" });
	assert.deepEqual(handles(entry.creators), ["a", "b", "c"]);
	assert.deepEqual(handles(entry.bench), ["d"]);
	assert.equal("pinned" in entry.creators![0], false);
});

test("a removal fills from the bench and keeps pins in place", () => {
	const entry: SnapshotPage = {
		path: "p", plat: "IG", stats: { wanted: 3 },
		creators: [c("a", { rank: 1 }), c("star", { rank: 2, pinned: true, pin_position: 2 }), c("b", { rank: 3 })],
		bench: [c("d")],
	};
	assert.deepEqual(handles(dropFromEntry(entry, new Set(["IG:a"]))), ["a"]);
	assert.deepEqual(handles(entry.creators), ["b", "star", "d"]);
	assert.equal(entry.passed, true);
	assert.deepEqual(entry.bench, []);
});

test("warnings say why a pin wouldn't have made it", () => {
	const p = fitness();
	assert.deepEqual(pinWarnings(p, c("ok")), []);
	assert.deepEqual(pinWarnings(p, c("big", { followers: 900_000, engagement_rate: 0.5 })), [
		"Outside the page's follower range",
		"Engagement below average for their size",
	]);
	assert.deepEqual(pinWarnings(p, c("quiet", { engagement_rate: null })), ["No engagement figure"]);
});
