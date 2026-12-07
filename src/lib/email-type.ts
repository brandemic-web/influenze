/**
 * Work vs personal email. The demo form takes work addresses only: `demoRequest`
 * rejects anything this calls Personal, and the form script warns on blur.
 * Shared by both, so the browser and the server always agree.
 */

/** Free mailbox brands, matched in any country form: gmail.com, yahoo.co.in, outlook.in, gmx.de… */
const PERSONAL_BRANDS = [
	"gmail", "googlemail", "yahoo", "ymail", "rocketmail", "hotmail", "outlook", "live", "msn",
	"icloud", "aol", "aim", "protonmail", "proton", "gmx", "yandex", "rediffmail", "zohomail",
	"tutanota", "mail", "inbox", "qq", "naver", "daum", "rambler", "libero", "laposte",
];
const BRAND_DOMAIN = new RegExp(`^(${PERSONAL_BRANDS.join("|")})\\.((co|com|net|org)\\.)?[a-z]{2,3}$`);

/** Free and disposable providers whose names don't follow the brand.tld pattern above. */
const PERSONAL_DOMAINS = new Set([
	"me.com", "mac.com", "pm.me", "tuta.io", "tutamail.com", "hey.com", "fastmail.com", "fastmail.fm",
	"duck.com", "web.de", "163.com", "126.com", "sina.com", "rediff.com", "lycos.com", "hushmail.com", "t-online.de",
	// Disposable / temporary inboxes.
	"mailinator.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com", "10minutemail.com",
	"temp-mail.org", "tempmail.com", "tempmail.net", "yopmail.com", "trashmail.com", "getnada.com",
	"maildrop.cc", "dispostable.com", "throwawaymail.com", "mailnesia.com", "mohmal.com", "emailondeck.com",
	"fakeinbox.com", "mintemail.com", "spamgourmet.com", "burnermail.io",
]);

/**
 * Misspellings of the big free providers (gamil, gmial, yaho, hotmial, outlok) are
 * personal too: autofill happily replays a typo. Only slips a hand actually makes
 * count, so real companies one letter away (email.ai, grail.com, icloudy.com) pass.
 */
const TYPO_BRANDS = ["gmail", "googlemail", "yahoo", "hotmail", "outlook", "icloud", "rediffmail", "protonmail"];
const TYPO_TLDS = new Set(["com", "con", "cm", "co", "in", "co.in", "net", "co.uk", "ca", "com.au"]);

/** Keys beside each other on a QWERTY keyboard: the only wrong letters a typo produces. */
const QWERTY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const adjacentKeys = (a: string, b: string) =>
	QWERTY_ROWS.some((row) => Math.abs(row.indexOf(a) - row.indexOf(b)) === 1 && row.includes(a) && row.includes(b)) ||
	QWERTY_ROWS.some((row, r) => r > 0 && Math.abs(row.indexOf(a) - QWERTY_ROWS[r - 1].indexOf(b)) <= 1 && row.includes(a) && QWERTY_ROWS[r - 1].includes(b)) ||
	QWERTY_ROWS.some((row, r) => r > 0 && Math.abs(row.indexOf(b) - QWERTY_ROWS[r - 1].indexOf(a)) <= 1 && row.includes(b) && QWERTY_ROWS[r - 1].includes(a));

/** One slip from `brand`, keeping its first letter: swapped neighbours, a dropped letter, a neighbouring key, or an extra letter. */
function isTypoOf(label: string, brand: string): boolean {
	if (label === brand || label[0] !== brand[0]) return false;
	if (label.length === brand.length) {
		const diff = [...label].flatMap((c, i) => (c === brand[i] ? [] : [i]));
		if (diff.length === 1) return adjacentKeys(label[diff[0]], brand[diff[0]]);
		return diff.length === 2 && diff[1] === diff[0] + 1 && label[diff[0]] === brand[diff[1]] && label[diff[1]] === brand[diff[0]];
	}
	if (label.length === brand.length - 1) return [...brand].some((_, i) => brand.slice(0, i) + brand.slice(i + 1) === label);
	if (label.length === brand.length + 1) {
		// An extra trailing letter only counts when it repeats the last one (gmaill, yahooo), not icloud → icloudy.
		if (label.startsWith(brand)) return label.at(-1) === brand.at(-1);
		return [...label].some((_, i) => i < label.length - 1 && label.slice(0, i) + label.slice(i + 1) === brand);
	}
	return false;
}

function isProviderTypo(domain: string): boolean {
	const [label, ...rest] = domain.split(".");
	return TYPO_TLDS.has(rest.join(".")) && TYPO_BRANDS.some((brand) => isTypoOf(label, brand));
}

export function emailType(email: string): "Work" | "Personal" {
	const domain = email.split("@").pop()?.trim().toLowerCase() ?? "";
	return PERSONAL_DOMAINS.has(domain) || BRAND_DOMAIN.test(domain) || isProviderTypo(domain) ? "Personal" : "Work";
}

export const isWorkEmail = (email: string): boolean => emailType(email) === "Work";
