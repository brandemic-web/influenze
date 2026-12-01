/**
 * Creators taken off the pages, for one page or every page. A removed
 * creator drops off the snapshot at once and every later search skips them.
 */

import { arrange, placedPins, restat } from "./arrange.ts";
import { removalKey } from "./ranking.ts";
import type { Creator, Platform, Removal, Snapshot, SnapshotPage } from "./types.ts";

/** Why a creator was removed, as the Studio offers it. */
export const REMOVAL_REASONS: Record<string, string> = {
	wrong_niche: "Wrong niche",
	brand_page: "Brand / business page",
	meme_page: "UGC / meme page",
	not_indian: "Not Indian",
	inactive: "Inactive",
	other: "Other",
};

const PROFILE_HOSTS: Record<Platform, RegExp> = {
	IG: /^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#]+)/i,
	YT: /^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/@?([^/?#]+)/i,
};

/** A bare lower-case handle from a handle, @handle or profile link. */
export function normalizeHandle(raw: string, plat: Platform): string | null {
	let text = raw.trim();
	const match = PROFILE_HOSTS[plat].exec(text);
	if (match) text = match[1];
	text = text.replace(/^@+/, "").trim().toLowerCase();
	return text || null;
}

/** Creators kept off `page`: those removed everywhere plus those removed from that page. With no page, only the first. */
export function removedKeys(removed: Removal[], page?: string | null): Set<string> {
	return new Set(
		removed.filter((r) => r.page == null || (page != null && r.page === page)).map((r) => removalKey(r.plat, r.handle)),
	);
}

/**
 * Take removed creators off one snapshot page and its bench, fill the gap
 * from the bench (pins keep their spots) and redo the stats and gate.
 * Returns the creators dropped from the page.
 */
export function dropFromEntry(entry: SnapshotPage, keys: Set<string>): Creator[] {
	const plat = entry.plat ?? "";
	const creators = entry.creators ?? [];
	const bench = entry.bench ?? [];
	const gone = (c: Creator) => keys.has(removalKey(plat, String(c.handle ?? "")));
	const dropped = creators.filter(gone);
	if (!dropped.length && !bench.some(gone)) return [];
	const pool = [...creators, ...bench].filter((c) => !gone(c));
	const pins = placedPins(pool);
	const candidates = pool.filter((c) => !(c.pinned && c.pin_position));
	const want = entry.stats?.wanted || creators.length;
	[entry.creators, entry.bench] = arrange(candidates, pins, want);
	restat(entry);
	return dropped;
}

/** Drop removed creators from every page they are kept off, in place. Returns every creator dropped. */
export function applyRemovals(snapshot: Snapshot, removed: Removal[]): Creator[] {
	if (!removed.length) return [];
	const dropped: Creator[] = [];
	for (const entry of snapshot.pages) dropped.push(...dropFromEntry(entry, removedKeys(removed, entry.path)));
	return dropped;
}
