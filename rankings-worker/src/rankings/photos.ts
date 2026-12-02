/**
 * Creator photos. InsightIQ hands back the platform's own photo links, and
 * Instagram's expire within days, so each kept creator's photo is copied to
 * the public media bucket (media.influenze.ai/rankings/...). A copy that
 * fails leaves the creator without a photo; it never fails the page.
 */

import type { Creator, Platform } from "./types.ts";

export const PHOTOS_PREFIX = "rankings/";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const CONCURRENCY = 4;
/** Browsers and Cloudflare may keep a copy for a day; refreshes are months apart. */
const CACHE_CONTROL = "public, max-age=86400";
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

export interface PhotoStore {
	put(key: string, data: ArrayBuffer, options: { httpMetadata: { contentType: string; cacheControl: string } }): Promise<unknown>;
	delete(key: string): Promise<void>;
}

export interface Photos {
	bucket: PhotoStore;
	/** Public origin of the bucket, e.g. https://media.influenze.ai */
	origin: string;
	fetch: typeof fetch;
}

/** Where a copy lives: rankings/<plat>/<id>.<ext>, the same on every refresh so a photo is simply replaced. */
export function photoKey(plat: Platform, creator: Creator, contentType: string): string {
	const id = String(creator.external_id || creator.handle || "creator").replace(/[^A-Za-z0-9_.-]+/g, "_");
	return `${PHOTOS_PREFIX}${plat.toLowerCase()}/${id}.${EXTENSIONS[contentType]}`;
}

async function download(fetcher: typeof fetch, url: string): Promise<[ArrayBuffer, string] | null> {
	try {
		const res = await fetcher(url, { redirect: "follow", signal: AbortSignal.timeout(15_000) });
		const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
		if (res.status !== 200 || !(type in EXTENSIONS)) return null;
		const data = await res.arrayBuffer();
		if (!data.byteLength || data.byteLength > MAX_PHOTO_BYTES) return null;
		return [data, type];
	} catch {
		return null;
	}
}

/**
 * Copy each creator's photo and set `photo_url`. `done` holds keys already
 * copied in this run, so a creator on several pages is fetched once.
 * Returns how many photos were copied.
 */
export async function copyPhotos(photos: Photos, plat: Platform, creators: Creator[], done: Set<string> = new Set()): Promise<number> {
	let copied = 0;
	const queue = [...creators];
	async function worker(): Promise<void> {
		for (let creator = queue.shift(); creator; creator = queue.shift()) {
			creator.photo_url = null;
			if (!creator.image_url) continue;
			const got = await download(photos.fetch, creator.image_url);
			if (!got) continue;
			const [data, type] = got;
			const key = photoKey(plat, creator, type);
			if (!done.has(key)) {
				try {
					await photos.bucket.put(key, data, { httpMetadata: { contentType: type, cacheControl: CACHE_CONTROL } });
				} catch (err) {
					console.warn(`rankings photos: upload failed ${key}: ${err}`);
					continue;
				}
				done.add(key);
				copied++;
			}
			creator.photo_url = `${photos.origin}/${key}`;
		}
	}
	await Promise.all(Array.from({ length: CONCURRENCY }, worker));
	return copied;
}

/** Delete our copies of these creators' photos; links elsewhere are left alone. */
export async function deletePhotos(photos: Photos, creators: Creator[]): Promise<number> {
	const prefix = `${photos.origin}/${PHOTOS_PREFIX}`;
	let deleted = 0;
	for (const url of new Set(creators.map((c) => c.photo_url).filter((u): u is string => Boolean(u)))) {
		if (!url.startsWith(prefix)) continue;
		try {
			await photos.bucket.delete(url.slice(photos.origin.length + 1));
			deleted++;
		} catch (err) {
			console.warn(`rankings photos: could not delete ${url}: ${err}`);
		}
	}
	return deleted;
}
