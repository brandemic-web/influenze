/**
 * The shapes the Rankings service works with. Pages and removals come from
 * Sanity (camelCase, as the Studio stores them). The snapshot keeps the
 * snake_case shape the site build already reads.
 */

export type Platform = "IG" | "YT";
export type PageKind = "top" | "tier" | "category" | "city" | "language";
export type PageStatus = "active" | "hold" | "out_of_google";
export type TierName = "nano" | "micro" | "mid_tier" | "macro" | "mega";

export interface Recipe {
	plat: Platform;
	location: string;
	locationId: string | null;
	interest: string | null;
	topic: string | null;
	language: string | null;
	minFollowers: number | null;
	maxFollowers: number | null;
	tier: TierName | null;
	audienceLocation: string | null;
	audienceLocationId: string | null;
	audienceLocationPercent: number;
	audienceInterest: string | null;
	audienceInterestPercent: number;
	verified: boolean;
	accountType: "CREATOR" | "BUSINESS" | "PERSONAL" | null;
	engagementFloor: number;
	creatorsPerPage: number;
}

export interface Pin {
	handle: string;
	position: number;
	addedAt?: string | null;
}

export interface RankingPage {
	path: string;
	country: string;
	hub: string;
	slug: string;
	kind: PageKind;
	keyword: string;
	title: string;
	meta: string;
	heading: string;
	status: PageStatus;
	recipe: Recipe;
	pinned: Pin[];
	approved: string[];
}

/** A creator kept off one page (`page` set) or off every page (`page` null). */
export interface Removal {
	plat: Platform;
	handle: string;
	reason: string;
	page: string | null;
	addedAt?: string | null;
}

/** One creator as the backend's search returns them: public fields only. */
export interface Profile {
	platform_username?: string | null;
	external_id?: string | null;
	full_name?: string | null;
	url?: string | null;
	image_url?: string | null;
	is_verified?: boolean | null;
	follower_count?: number | null;
	subscriber_count?: number | null;
	engagement_rate?: number | null;
	average_likes?: number | null;
	average_views?: number | null;
	language?: string | null;
	creator_location?: { city?: string | null; state?: string | null; country?: string | null } | null;
	audience_interest_percent?: number | null;
}

/** One creator on a page, as the snapshot carries them. */
export interface Creator {
	handle: string;
	external_id?: string | null;
	name?: string | null;
	url?: string | null;
	image_url?: string | null;
	photo_url?: string | null;
	is_verified?: boolean;
	followers?: number | null;
	engagement_rate?: number | null;
	average_likes?: number | null;
	average_views?: number | null;
	tier?: TierName | null;
	location?: { city: string | null; state: string | null; country: string | null } | null;
	language?: string | null;
	audience_interest?: number | null;
	rank?: number | null;
	pinned?: boolean;
	pin_position?: number;
	/** Set while a run decides who goes on the page; never stored. */
	kept?: boolean;
}

export interface PageStats {
	total_results?: number | null;
	found?: number;
	kept?: number;
	wanted?: number;
	average_engagement?: number | null;
	tier_split?: Record<string, number>;
}

/** One page in the snapshot. */
export interface SnapshotPage {
	path: string;
	hub?: string;
	kind?: PageKind;
	keyword?: string;
	title?: string;
	meta?: string;
	heading?: string;
	url?: string;
	plat?: Platform;
	published?: boolean;
	indexed?: boolean;
	refreshed_at?: string;
	search_id?: string | null;
	passed?: boolean;
	fail_reason?: string | null;
	stats?: PageStats;
	creators?: Creator[];
	bench?: Creator[];
	/** Where each tier's last search stopped, so a refill carries on from there. */
	next_offsets?: Partial<Record<TierName, number>>;
}

export interface Snapshot {
	version?: number;
	refresh_id?: string;
	refreshed_at?: string;
	pages: SnapshotPage[];
}
