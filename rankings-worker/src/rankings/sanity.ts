/**
 * Pages and removals from Sanity. Each page is a `rankingPage` document; a
 * removal from one page sits on that page's `removed` list, and a removal
 * from every page on the single `rankingRemovals` document.
 */

import type { Pin, Platform, RankingPage, Recipe, Removal } from "./types.ts";

export interface SanityConfig {
	projectId: string;
	dataset: string;
	token: string;
	fetch?: typeof fetch;
}

const API_VERSION = "v2024-01-01";

export const PAGES_QUERY = `{
	"pages": *[_type == "rankingPage"] | order(path asc),
	"everywhere": *[_id == "rankingRemovals"][0].creators
}`;

async function query<T>(cfg: SanityConfig, groq: string): Promise<T> {
	const url = new URL(`https://${cfg.projectId}.api.sanity.io/${API_VERSION}/data/query/${cfg.dataset}`);
	url.searchParams.set("query", groq);
	url.searchParams.set("perspective", "published");
	const res = await (cfg.fetch ?? fetch)(url, { headers: { authorization: `Bearer ${cfg.token}` } });
	if (!res.ok) throw new Error(`Sanity query failed: HTTP ${res.status}`);
	return ((await res.json()) as { result: T }).result;
}

type Doc = Record<string, any>;

function recipeFrom(r: Doc = {}): Recipe {
	return {
		plat: r.plat,
		location: r.location ?? "India",
		locationId: r.locationId ?? null,
		interest: r.interest ?? null,
		topic: r.topic ?? null,
		language: r.language ?? null,
		minFollowers: r.minFollowers ?? null,
		maxFollowers: r.maxFollowers ?? null,
		tier: r.tier ?? null,
		audienceLocation: r.audienceLocation ?? null,
		audienceLocationId: r.audienceLocationId ?? null,
		audienceLocationPercent: r.audienceLocationPercent ?? 50,
		audienceInterest: r.audienceInterest ?? null,
		audienceInterestPercent: r.audienceInterestPercent ?? 20,
		verified: Boolean(r.verified),
		accountType: r.accountType ?? null,
		engagementFloor: r.engagementFloor,
		creatorsPerPage: r.creatorsPerPage ?? 10,
	};
}

export function pageFrom(doc: Doc): RankingPage {
	return {
		path: doc.path,
		country: doc.country,
		hub: doc.hub,
		slug: doc.slug,
		kind: doc.kind,
		keyword: doc.keyword,
		title: doc.title,
		meta: doc.meta,
		heading: doc.heading,
		status: doc.status ?? "active",
		recipe: recipeFrom(doc.recipe),
		pinned: ((doc.pinned ?? []) as Doc[]).map((p): Pin => ({ handle: String(p.handle).toLowerCase(), position: p.position, addedAt: p.addedAt ?? null })),
		approved: doc.approved ?? [],
	};
}

function removalFrom(item: Doc, page: string | null, plat?: Platform): Removal {
	return { plat: item.plat ?? plat, handle: String(item.handle).toLowerCase(), reason: item.reason ?? "", page, addedAt: item.addedAt ?? null };
}

/** Every page, in path order, and every removal. A page missing its recipe is logged and skipped. */
export async function loadPages(cfg: SanityConfig): Promise<{ pages: RankingPage[]; removals: Removal[] }> {
	const { pages: docs, everywhere } = await query<{ pages: Doc[]; everywhere: Doc[] | null }>(cfg, PAGES_QUERY);
	const pages: RankingPage[] = [];
	const removals: Removal[] = (everywhere ?? []).map((item) => removalFrom(item, null));
	for (const doc of docs) {
		if (!doc.path || !doc.recipe?.plat || doc.recipe.engagementFloor == null) {
			console.error(`rankings: skipping malformed page ${doc._id}`);
			continue;
		}
		const page = pageFrom(doc);
		pages.push(page);
		for (const item of (doc.removed ?? []) as Doc[]) removals.push(removalFrom(item, page.path, page.recipe.plat));
	}
	return { pages, removals };
}
