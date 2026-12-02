import { useCallback, useEffect, useState } from "react";
import { useClient } from "sanity";

/**
 * What the Rankings screen reads: the page documents and removals from
 * Sanity, each page's creators from the Rankings service's snapshot (the same
 * file the site builds from), and the numbers the service copies into Sanity.
 */

export const RANKINGS_SERVICE_URL = "https://influenze-rankings.web-455.workers.dev";
export const API_VERSION = "2024-01-01";

export const REMOVAL_REASONS: Record<string, string> = {
	wrong_niche: "Wrong niche",
	brand_page: "Brand / business page",
	meme_page: "UGC / meme page",
	not_indian: "Not Indian",
	inactive: "Inactive",
	other: "Other",
};

export interface Pin { _key: string; handle: string; position: number; addedAt?: string }
export interface Removal { _key: string; handle: string; reason?: string; plat?: "IG" | "YT"; addedAt?: string }

export interface PageDoc {
	_id: string;
	_updatedAt: string;
	path: string;
	heading?: string;
	status?: "active" | "out_of_google" | "hold";
	recipe?: { plat?: "IG" | "YT"; creatorsPerPage?: number };
	pinned?: Pin[];
	removed?: Removal[];
	approved?: string[];
	reviewedAt?: string;
	editedAt?: string;
	lastSync?: { at?: string; message?: string; error?: string };
}

export interface Creator {
	handle: string;
	name?: string | null;
	url?: string | null;
	photo_url?: string | null;
	followers?: number | null;
	engagement_rate?: number | null;
	audience_interest?: number | null;
	tier?: string | null;
	rank?: number | null;
	pinned?: boolean;
	pin_position?: number;
	is_verified?: boolean;
}

export interface SnapshotPage {
	path: string;
	url?: string;
	passed?: boolean;
	fail_reason?: string | null;
	refreshed_at?: string;
	stats?: { wanted?: number; kept?: number; total_results?: number | null; average_engagement?: number | null };
	creators?: Creator[];
	bench?: Creator[];
}

export interface PageNumbers {
	path: string;
	spend?: { searches: number; returned: number; cost_rs: number; last_cost_rs?: number; last_at?: string | null } | null;
	signups?: { signups: number; recent: number; last_at?: string | null } | null;
	traffic?: {
		impressions?: number;
		clicks?: number;
		position?: number | null;
		top_queries?: { query: string; clicks: number; impressions: number }[];
		views?: number;
		visitors?: number;
		signup_clicks?: number;
	} | null;
}

export interface Stats { updatedAt?: string; notes?: string[]; trafficDays?: number; pages?: PageNumbers[] }

const QUERY = `{
	"pages": *[_type == "rankingPage" && !(_id in path("drafts.**"))] | order(path asc) {
		_id, _updatedAt, path, heading, status, recipe { plat, creatorsPerPage },
		pinned, removed, approved, reviewedAt, editedAt, lastSync
	},
	"everywhere": *[_id == "rankingRemovals"][0].creators,
	"stats": *[_id == "rankingStats"][0] { updatedAt, notes, trafficDays, pages }
}`;

export function handleOf(creator: { handle?: string | null }): string {
	return String(creator.handle ?? "").trim().replace(/^@+/, "").toLowerCase();
}

export type ReviewState = "reviewed" | "needs_review" | "not_reviewed";
export const REVIEW_LABELS: Record<ReviewState, string> = { reviewed: "Reviewed", needs_review: "Needs review", not_reviewed: "Not reviewed" };

/** Creators on the page nobody has approved yet; pinned ones count as approved. */
export function newHandles(page: PageDoc, entry?: SnapshotPage): string[] {
	const approved = new Set([...(page.approved ?? []), ...(page.pinned ?? []).map((p) => p.handle)]);
	return (entry?.creators ?? []).filter((c) => !c.pinned && !approved.has(handleOf(c))).map(handleOf);
}

/** Reviewed while everyone on the page is approved; a refresh that brings someone new turns it back. */
export function reviewState(page: PageDoc, entry?: SnapshotPage): [ReviewState, number] {
	const fresh = newHandles(page, entry).length;
	if (!page.approved?.length) return ["not_reviewed", fresh];
	return [fresh ? "needs_review" : "reviewed", fresh];
}

/** True from a hand edit until the Rankings service has written back. */
export function waitingForService(page: PageDoc): boolean {
	return Boolean(page.editedAt && (!page.lastSync?.at || page.lastSync.at < page.editedAt));
}

export function useRankingsData() {
	const client = useClient({ apiVersion: API_VERSION });
	const [pages, setPages] = useState<PageDoc[]>([]);
	const [everywhere, setEverywhere] = useState<Removal[]>([]);
	const [stats, setStats] = useState<Stats | null>(null);
	const [snapshot, setSnapshot] = useState<Map<string, SnapshotPage>>(new Map());
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);

	const load = useCallback(async () => {
		try {
			const [docs, snap] = await Promise.all([
				client.fetch<{ pages: PageDoc[]; everywhere: Removal[] | null; stats: Stats | null }>(QUERY),
				// A new address each time, so the browser never answers from its cache.
				fetch(`${RANKINGS_SERVICE_URL}/snapshot.json?at=${Date.now()}`).then(
					(r) => (r.ok ? r.json() : { pages: [] }) as Promise<{ pages: SnapshotPage[] }>,
				),
			]);
			setPages(docs.pages);
			setEverywhere(docs.everywhere ?? []);
			setStats(docs.stats);
			setSnapshot(new Map(snap.pages.map((p) => [p.path, p])));
			setError(null);
		} catch (err) {
			setError(String(err));
		} finally {
			setLoading(false);
		}
	}, [client]);

	useEffect(() => {
		load();
		// Reload when a page document changes: an edit here, in the form, or the service writing back.
		const sub = client
			.listen(`*[_type in ["rankingPage", "rankingRemovals", "rankingStats"]]`, {}, { visibility: "query", includeResult: false })
			.subscribe(() => load());
		return () => sub.unsubscribe();
	}, [client, load]);

	return { pages, everywhere, stats, snapshot, error, loading, reload: load, client };
}

export function numbersFor(stats: Stats | null, path: string): PageNumbers | undefined {
	return stats?.pages?.find((p) => p.path === path);
}

export const formatNumber = (n?: number | null) => (n == null ? "–" : n.toLocaleString("en-IN"));
export const formatDate = (iso?: string | null) =>
	iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "–";
export const pageId = (doc: PageDoc) => doc._id.replace(/^drafts\./, "");
/** A page in the screen's address: the path with dots, e.g. in.youtubers.tech */
export const routeKey = (path: string) => path.replaceAll("/", ".");
export const pathOfRoute = (key: string) => key.replaceAll(".", "/");
