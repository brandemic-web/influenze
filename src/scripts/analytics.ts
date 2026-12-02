/**
 * Shared by attribution.ts and demo-form.ts: sending an event, and reading the
 * ad tags saved in the `iz_attr` cookie.
 */

export const COOKIE = "iz_attr";

/** Ad click IDs and campaign tags kept from the landing URL. */
export const PARAMS = [
	"gclid",
	"gbraid",
	"wbraid",
	"fbclid",
	// LinkedIn's click ID, added by Campaign Manager's enhanced conversion tracking.
	"li_fat_id",
	"utm_source",
	"utm_medium",
	"utm_campaign",
	"utm_term",
	"utm_content",
	// Google Ads ValueTrack tags on marketing's ad URLs.
	"device",
	"placement",
];

declare global {
	interface Window {
		dataLayer?: Record<string, unknown>[];
		gtag?: (...args: unknown[]) => void;
		/** Set by Layout.astro when dev GA loads without GTM (PR previews). */
		izDirectGa?: boolean;
	}
}

/** To GTM's dataLayer in prod; straight to dev GA on PR previews, which have no GTM. */
export function sendEvent(name: string, params: Record<string, string>) {
	if (window.izDirectGa && window.gtag) {
		window.gtag("event", name, params);
		return;
	}
	window.dataLayer = window.dataLayer || [];
	window.dataLayer.push({ event: name, ...params });
}

/** Which part of the page the CTA sits in (`data-cta-location`), for comparing buttons in GA4. */
export function ctaLocation(link: Element): string {
	return link.closest("[data-cta-location]")?.getAttribute("data-cta-location") || "page";
}

/** The button's visible text, trimmed for an event parameter. */
export function ctaText(link: Element): string {
	return (link.textContent || "").trim().replace(/\s+/g, " ").slice(0, 100);
}

export function savedTouch(): Record<string, unknown> {
	const raw = document.cookie.split("; ").find((c) => c.startsWith(`${COOKIE}=`));
	try {
		return raw ? JSON.parse(decodeURIComponent(raw.slice(COOKIE.length + 1))) : {};
	} catch {
		return {};
	}
}
