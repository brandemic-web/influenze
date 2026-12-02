import assert from "node:assert/strict";
import { test } from "node:test";

import { copyPhotos, deletePhotos, type PhotoStore } from "../src/rankings/photos.ts";
import { removalKey } from "../src/rankings/ranking.ts";
import { applyRemovals, normalizeHandle, removedKeys } from "../src/rankings/removals.ts";
import type { Creator, Removal, Snapshot } from "../src/rankings/types.ts";

const creator = (handle: string, rank: number, extra: Partial<Creator> = {}): Creator => ({
	handle, rank, followers: 100_000, engagement_rate: 2, tier: "macro", photo_url: null, ...extra,
});
const removal = (handle: string, page: string | null = null, plat: Removal["plat"] = "IG"): Removal => ({ plat, handle, reason: "", page });

function snapshot(): Snapshot {
	return {
		pages: [
			{
				path: "in/instagram-influencers/fitness", plat: "IG", passed: true, fail_reason: null,
				stats: { kept: 3, wanted: 3, average_engagement: 2, tier_split: { macro: 3 } },
				creators: [creator("a", 1), creator("Bee", 2, { photo_url: "https://media.test/rankings/ig/b.jpg", tier: "mega", engagement_rate: 4 }), creator("c", 3)],
			},
			{ path: "in/instagram-influencers/food", plat: "IG", passed: true, fail_reason: null, stats: { kept: 2, wanted: 2 }, creators: [creator("x", 1), creator("y", 2)] },
			{ path: "in/youtubers/tech", plat: "YT", passed: true, stats: { kept: 1, wanted: 1 }, creators: [creator("bee", 1)] },
		],
	};
}

test("handles from a handle, @handle or profile link", () => {
	assert.equal(normalizeHandle("@Bee", "IG"), "bee");
	assert.equal(normalizeHandle("bee", "IG"), "bee");
	assert.equal(normalizeHandle("https://www.instagram.com/Bee/", "IG"), "bee");
	assert.equal(normalizeHandle("   ", "IG"), null);
});

test("keys ignore case and the @ sign", () => {
	assert.equal(removalKey("IG", "@Bee"), "IG:bee");
	assert.equal(removalKey("IG", "bee"), "IG:bee");
	assert.notEqual(removalKey("YT", "bee"), removalKey("IG", "bee"));
});

test("a removal drops, re-ranks and re-gates", () => {
	const snap = snapshot();
	assert.deepEqual(applyRemovals(snap, [removal("bee")]).map((c) => c.handle), ["Bee"]);
	const fitness = snap.pages[0];
	assert.deepEqual(fitness.creators!.map((c) => [c.handle, c.rank]), [["a", 1], ["c", 2]]);
	assert.equal(fitness.passed, false);
	assert.equal(fitness.fail_reason, "2 of 3 creators");
	assert.deepEqual(fitness.stats, { kept: 2, wanted: 3, average_engagement: 2, tier_split: { macro: 2 } });
	assert.equal(snap.pages[2].creators!.length, 1); // the same handle on YouTube is someone else
});

test("nothing to drop changes nothing", () => {
	const snap = snapshot();
	assert.deepEqual(applyRemovals(snap, []), []);
	assert.deepEqual(applyRemovals(snap, [removal("nobody")]), []);
	assert.deepEqual(snap, snapshot());
});

test("a removal for one page leaves the others alone", () => {
	const snap = snapshot();
	snap.pages[1].creators!.push(creator("a", 3));
	assert.deepEqual(applyRemovals(snap, [removal("a", "in/instagram-influencers/fitness")]).map((c) => c.handle), ["a"]);
	assert.deepEqual(snap.pages[1].creators!.map((c) => c.handle), ["x", "y", "a"]);
});

test("a page's removals add to the ones for every page", () => {
	const removed = [removal("all"), removal("here", "in/instagram-influencers/fitness"), removal("there", "in/instagram-influencers/food")];
	assert.deepEqual(removedKeys(removed), new Set(["IG:all"]));
	assert.deepEqual(removedKeys(removed, "in/instagram-influencers/fitness"), new Set(["IG:all", "IG:here"]));
});

function fakeBucket() {
	const puts: Record<string, string> = {};
	const deleted: string[] = [];
	const bucket: PhotoStore = {
		async put(key, _data, options) {
			puts[key] = options.httpMetadata.contentType;
		},
		async delete(key) {
			deleted.push(key);
		},
	};
	return { bucket, puts, deleted };
}

test("photo deletes only touch our own copies", async () => {
	const { bucket, deleted } = fakeBucket();
	const photos = { bucket, origin: "https://media.test", fetch };
	const creators = [{ handle: "a", photo_url: "https://media.test/rankings/ig/b.jpg" }, { handle: "b", photo_url: "https://cdn.example/x.jpg" }, { handle: "c", photo_url: null }];
	assert.equal(await deletePhotos(photos, creators), 1);
	assert.deepEqual(deleted, ["rankings/ig/b.jpg"]);
});

test("photos are copied once per run, and a bad one is left without a photo", async () => {
	const { bucket, puts } = fakeBucket();
	const served: string[] = [];
	const fakeFetch = (async (url: string) => {
		served.push(url);
		if (url.endsWith("/html")) return new Response("<p>", { headers: { "content-type": "text/html" } });
		if (url.endsWith("/gone")) return new Response("", { status: 404 });
		return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg; charset=binary" } });
	}) as typeof fetch;
	const photos = { bucket, origin: "https://media.test", fetch: fakeFetch };
	const done = new Set<string>();
	const creators: Creator[] = [
		{ handle: "a", external_id: "111", image_url: "https://img/a" },
		{ handle: "Odd Name", image_url: "https://img/b" },
		{ handle: "c", image_url: "https://img/html" },
		{ handle: "d", image_url: "https://img/gone" },
		{ handle: "e", image_url: null },
	];
	assert.equal(await copyPhotos(photos, "IG", creators, done), 2);
	assert.deepEqual(creators.map((c) => c.photo_url), [
		"https://media.test/rankings/ig/111.jpg", "https://media.test/rankings/ig/Odd_Name.jpg", null, null, null,
	]);
	assert.deepEqual(puts, { "rankings/ig/111.jpg": "image/jpeg", "rankings/ig/Odd_Name.jpg": "image/jpeg" });
	// The same creator on a second page: linked, not uploaded again.
	const again: Creator[] = [{ handle: "a", external_id: "111", image_url: "https://img/a" }];
	assert.equal(await copyPhotos(photos, "IG", again, done), 0);
	assert.equal(again[0].photo_url, "https://media.test/rankings/ig/111.jpg");
});
