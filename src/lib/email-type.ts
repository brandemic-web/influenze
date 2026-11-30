/**
 * Flags personal mailbox providers so sales can tell a work address at a glance.
 * Nothing is rejected: the label only lands in the sheet.
 */
const PERSONAL_DOMAINS = new Set([
	"gmail.com", "googlemail.com",
	"yahoo.com", "yahoo.co.in", "yahoo.in", "ymail.com", "rocketmail.com",
	"outlook.com", "hotmail.com", "live.com", "msn.com",
	"icloud.com", "me.com", "mac.com",
	"aol.com", "proton.me", "protonmail.com",
	"rediffmail.com", "gmx.com", "mail.com", "yandex.com",
]);

export function emailType(email: string): "Work" | "Personal" {
	const domain = email.split("@").pop()?.toLowerCase() ?? "";
	return PERSONAL_DOMAINS.has(domain) ? "Personal" : "Work";
}
