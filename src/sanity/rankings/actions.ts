import type { SanityClient } from "sanity";

import { handleOf, type PageDoc, type SnapshotPage } from "./data";

/**
 * Hand edits from the Rankings screen. Each one changes the page document
 * (or the every-page removal list) and stamps `editedAt`; the Rankings
 * service hears of it through a Sanity webhook, re-places the creators,
 * fills any gap and writes the outcome back to `lastSync`. Review marks need
 * no service and don't stamp `editedAt`.
 */

const REMOVALS_ID = "rankingRemovals";
const key = () => Math.random().toString(36).slice(2, 12);
const now = () => new Date().toISOString();

export async function removeCreators(
	client: SanityClient,
	page: PageDoc,
	handles: string[],
	reason: string,
	scope: "page" | "everywhere",
): Promise<void> {
	const at = now();
	const gone = new Set(handles);
	const tx = client.transaction();
	if (scope === "page") {
		const already = new Set((page.removed ?? []).map((r) => r.handle));
		const items = handles.filter((h) => !already.has(h)).map((handle) => ({ _key: key(), _type: "removal", handle, reason, addedAt: at }));
		tx.patch(page._id, (p) => p.setIfMissing({ removed: [] }).append("removed", items));
	} else {
		const items = handles.map((handle) => ({ _key: key(), _type: "removal", plat: page.recipe?.plat, handle, reason, addedAt: at }));
		tx.createIfNotExists({ _id: REMOVALS_ID, _type: REMOVALS_ID, creators: [] });
		tx.patch(REMOVALS_ID, (p) => p.setIfMissing({ creators: [] }).append("creators", items).set({ editedAt: at }));
	}
	// A removed creator can't stay pinned here.
	const pins = (page.pinned ?? []).filter((p) => !gone.has(p.handle));
	tx.patch(page._id, (p) => p.set({ pinned: pins, editedAt: at }));
	await tx.commit();
}

export async function restoreRemoval(client: SanityClient, page: PageDoc, removalKey: string, everywhere: boolean): Promise<void> {
	const at = now();
	if (everywhere) await client.patch(REMOVALS_ID).unset([`creators[_key=="${removalKey}"]`]).set({ editedAt: at }).commit();
	else await client.patch(page._id).unset([`removed[_key=="${removalKey}"]`]).set({ editedAt: at }).commit();
}

export async function pinCreator(client: SanityClient, page: PageDoc, rawHandle: string, position: number): Promise<string> {
	const handle = cleanHandle(rawHandle);
	if (!handle) throw new Error("Enter a handle or profile link.");
	if ((page.removed ?? []).some((r) => r.handle === handle)) throw new Error(`@${handle} is removed from this page. Restore them first.`);
	const pins = (page.pinned ?? []).filter((p) => p.handle !== handle);
	pins.push({ _key: key(), handle, position, addedAt: now() });
	await client.patch(page._id).set({ pinned: pins.map((p) => ({ ...p, _type: "pin" })), editedAt: now() }).commit();
	return handle;
}

export async function unpinCreator(client: SanityClient, page: PageDoc, handle: string): Promise<void> {
	await client.patch(page._id).set({ pinned: (page.pinned ?? []).filter((p) => p.handle !== handle), editedAt: now() }).commit();
}

/** Approve everyone on the page now, or take that back so it needs review again. */
export async function setReviewed(client: SanityClient, page: PageDoc, entry: SnapshotPage | undefined, reviewed: boolean): Promise<void> {
	const current = new Set((entry?.creators ?? []).map(handleOf));
	const approved = new Set(page.approved ?? []);
	for (const h of current) reviewed ? approved.add(h) : approved.delete(h);
	const patch = client.patch(page._id).set({ approved: [...approved].sort() });
	await (reviewed ? patch.set({ reviewedAt: now() }) : patch).commit();
}

/** A bare lower-case handle from a handle, @handle or profile link. */
export function cleanHandle(raw: string): string | null {
	let text = raw.trim();
	const link = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|youtube\.com)\/@?([^/?#]+)/i.exec(text);
	if (link) text = link[1];
	text = text.replace(/^@+/, "").trim().toLowerCase();
	return text || null;
}
