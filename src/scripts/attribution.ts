import { DEMO_HREF } from "../data/demo";
import { APP_URL } from "../data/site";
import { COOKIE, PARAMS, ctaLocation, ctaText, savedTouch, sendEvent } from "./analytics";

/**
 * Signup attribution, the website half. The app reads the `iz_attr` cookie at
 * signup and the backend reports the conversion with it — see
 * backend/app/api/v1/utils/influenze_conversions.py.
 *
 * 1. Landing: ad click IDs, UTMs and an outside referrer go into `iz_attr` on
 *    `.influenze.ai`, so app.influenze.ai can read them.
 * 2. CTA click: a `signup_cta_click` dataLayer event (`demo_cta_click` for a
 *    Request a demo button), for GTM to forward to GA4,
 *    and the button's cta_id with its page into `iz_attr`, so the signup records it.
 *    On PR previews (dev GA, no GTM) it goes to GA directly, and the saved tags
 *    ride along in the link, since the dev app can't read this site's cookies.
 */

const MAX_AGE_S = 90 * 24 * 60 * 60;
const MAX_VALUE = 300;
const ROOT_DOMAIN = "influenze.ai";
const APP_HOST = new URL(APP_URL).host;
const DEMO_URL = new URL(DEMO_HREF, location.origin);

function isOwnHost(host: string): boolean {
	return host === ROOT_DOMAIN || host.endsWith(`.${ROOT_DOMAIN}`);
}

/** Origin and path only: a referrer's query string can carry someone else's data. */
function outsideReferrer(): string | null {
	try {
		const ref = new URL(document.referrer);
		const own = ref.hostname === location.hostname || isOwnHost(ref.hostname);
		return own ? null : `${ref.origin}${ref.pathname}`;
	} catch {
		return null;
	}
}

// Last non-direct touch wins: a visit with no click IDs, UTMs or outside
// referrer (typing the URL, moving between pages) keeps the one before it.
function captureLanding() {
	const query = new URLSearchParams(location.search);
	const touch: Record<string, string | number> = {};
	for (const key of PARAMS) {
		const value = query.get(key)?.trim();
		if (value) touch[key] = value.slice(0, MAX_VALUE);
	}
	const referrer = outsideReferrer();
	if (!Object.keys(touch).length && !referrer) return;

	if (referrer) touch.referrer = referrer.slice(0, MAX_VALUE);
	touch.landing_url = `${location.origin}${location.pathname}`.slice(0, MAX_VALUE);
	// A reload or Back on the same ad URL is the same touch: keep the CTA it led to.
	const saved = savedTouch();
	if (sameTouch(saved, touch)) {
		for (const key of CTA_KEYS) if (saved[key] !== undefined) touch[key] = saved[key] as string;
	}
	touch.captured_at = Date.now();
	writeTouch(touch);
}

function sameTouch(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
	return [...PARAMS, "referrer", "landing_url"].every((key) => a[key] === b[key]);
}

function writeTouch(touch: Record<string, unknown>) {
	// Without the Domain attribute (localhost, preview URLs) the cookie stays
	// on this host, which is all a test needs.
	const domain = isOwnHost(location.hostname) ? `; Domain=.${ROOT_DOMAIN}` : "";
	const secure = location.protocol === "https:" ? "; Secure" : "";
	document.cookie =
		`${COOKIE}=${encodeURIComponent(JSON.stringify(touch))}` +
		`; Path=/; Max-Age=${MAX_AGE_S}; SameSite=Lax${domain}${secure}`;
}

/** Fields the CTA click adds to `iz_attr`, so the signup says which button led to it. */
const CTA_KEYS = ["cta_id", "cta_page"];

/**
 * The button the visitor is signing up through. A Sign up without a cta_id
 * (the header, say) clears an earlier one, so the signup names the button
 * actually used.
 */
function rememberCta(ctaId: string | undefined) {
	const touch = savedTouch();
	if (ctaId) {
		touch.cta_id = ctaId.slice(0, MAX_VALUE);
		touch.cta_page = `${location.origin}${location.pathname}`.slice(0, MAX_VALUE);
	} else if (!touch.cta_id) {
		return;
	} else {
		for (const key of CTA_KEYS) delete touch[key];
	}
	writeTouch(touch);
}

/** For an app on another domain (the dev app on previews): the tags go in the link. */
function carryTouch(link: HTMLAnchorElement) {
	if (isOwnHost(link.hostname)) return;
	const touch = savedTouch();
	const url = new URL(link.href);
	for (const key of [...PARAMS, ...CTA_KEYS]) {
		const value = touch[key];
		if (typeof value === "string" && !url.searchParams.has(key)) {
			url.searchParams.set(key, value);
		}
	}
	link.href = url.href;
}

/** Same page, ignoring a trailing slash and the query. */
function isDemoLink(link: HTMLAnchorElement): boolean {
	const path = (p: string) => p.replace(/\/+$/, "");
	return link.origin === DEMO_URL.origin && path(link.pathname) === path(DEMO_URL.pathname);
}

function trackCtaClicks() {
	// Capture phase, so it still records when a component stops propagation.
	document.addEventListener(
		"click",
		(event) => {
			const link = (event.target as Element | null)?.closest?.("a[href]");
			if (!(link instanceof HTMLAnchorElement)) return;
			if (isDemoLink(link)) {
				sendEvent("demo_cta_click", {
					cta_text: ctaText(link),
					cta_location: ctaLocation(link),
					page_path: location.pathname,
				});
				return;
			}
			if (link.host !== APP_HOST) return;
			rememberCta(link.dataset.ctaId);
			carryTouch(link);
			const params: Record<string, string> = {
				cta_text: ctaText(link),
				cta_location: ctaLocation(link),
				page_path: location.pathname,
				// Which landing page the click came from, under marketing's name.
				page_source: location.pathname,
			};
			// Marketing's name for the button, on the landing pages' hero (data/ctaIds.ts).
			const ctaId = link.dataset.ctaId;
			if (ctaId) params.cta_id = ctaId;
			sendEvent("signup_cta_click", params);
		},
		true,
	);
}

captureLanding();
trackCtaClicks();
