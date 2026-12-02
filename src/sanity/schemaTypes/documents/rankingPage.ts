import { defineArrayMember, defineField, defineType } from "sanity";

/**
 * One public ranking page (e.g. /in/instagram-influencers/fitness/): its
 * copy, who to search for, and the hand edits made in the Rankings screen.
 * The Rankings service (rankings-worker/) reads these to refresh the pages;
 * creators themselves live in its snapshot, not here.
 */

const PLATFORM_HUBS: Record<string, string> = { IG: "instagram-influencers", YT: "youtubers" };
const instagramOnly = ({ parent }: { parent?: { plat?: string } }) => parent?.plat !== "IG";

const handleItem = (name: string, title: string, fields: ReturnType<typeof defineField>[] = []) =>
	defineArrayMember({
		type: "object",
		name,
		title,
		fields: [defineField({ name: "handle", title: "Handle", type: "string" }), ...fields, defineField({ name: "addedAt", title: "Added", type: "datetime" })],
		preview: { select: { title: "handle", subtitle: "reason" }, prepare: ({ title, subtitle }) => ({ title: `@${title}`, subtitle }) },
	});

export default defineType({
	name: "rankingPage",
	title: "Ranking Page",
	type: "document",
	groups: [
		{ name: "page", title: "Page", default: true },
		{ name: "recipe", title: "Who to find" },
		{ name: "edits", title: "Hand edits" },
	],
	fields: [
		defineField({
			name: "path",
			title: "Path",
			type: "string",
			group: "page",
			description: "The page's address without slashes at either end, e.g. in/instagram-influencers/fitness.",
			validation: (Rule) =>
				Rule.required().custom((value, context) => {
					if (!value) return true;
					const parts = value.split("/");
					if (parts.length !== 3 || !parts.every((p) => /^[a-z0-9-]+$/.test(p))) return "Use country/hub/page, e.g. in/youtubers/tech.";
					const plat = (context.document?.recipe as { plat?: string } | undefined)?.plat;
					if (plat && parts[1] !== PLATFORM_HUBS[plat]) return `A ${plat === "IG" ? "Instagram" : "YouTube"} page lives under ${PLATFORM_HUBS[plat]}.`;
					return true;
				}),
		}),
		defineField({
			name: "status",
			title: "Publishing",
			type: "string",
			group: "page",
			initialValue: "active",
			options: {
				layout: "radio",
				list: [
					{ value: "active", title: "On the site and in Google" },
					{ value: "out_of_google", title: "On the site, kept out of Google" },
					{ value: "hold", title: "On hold (off the site)" },
				],
			},
			validation: (Rule) => Rule.required(),
		}),
		defineField({ name: "heading", title: "Heading", type: "string", group: "page", validation: (Rule) => Rule.required() }),
		defineField({ name: "title", title: "Title (browser tab and Google)", type: "string", group: "page", validation: (Rule) => Rule.required() }),
		defineField({ name: "meta", title: "Meta description", type: "text", rows: 3, group: "page", validation: (Rule) => Rule.required() }),
		defineField({ name: "keyword", title: "Google search it answers", type: "string", group: "page", validation: (Rule) => Rule.required() }),
		defineField({
			name: "kind",
			title: "Page type",
			type: "string",
			group: "page",
			options: { list: ["top", "tier", "category", "city", "language"] },
			validation: (Rule) => Rule.required(),
		}),
		defineField({ name: "monthlySearches", title: "Monthly searches (India)", type: "number", group: "page" }),
		defineField({ name: "confidence", title: "Confidence", type: "string", group: "page" }),
		defineField({ name: "notes", title: "Notes", type: "text", rows: 2, group: "page" }),
		defineField({
			name: "recipe",
			title: "Who to find",
			type: "object",
			group: "recipe",
			description: "Changes apply at the page's next refresh.",
			options: { collapsible: false },
			fields: [
				defineField({
					name: "plat",
					title: "Platform",
					type: "string",
					options: { list: [{ value: "IG", title: "Instagram" }, { value: "YT", title: "YouTube" }], layout: "radio" },
					validation: (Rule) => Rule.required(),
				}),
				defineField({ name: "location", title: "Creator location", type: "string", initialValue: "India" }),
				defineField({
					name: "locationId",
					title: "Creator location id",
					type: "string",
					description: "InsightIQ's id for the location (India: 8fd1ae5e-87c9-4654-b57d-3d6238d1b0fe). A page without one isn't searched.",
				}),
				defineField({ name: "interest", title: "Creator interest", type: "string", hidden: instagramOnly, description: "InsightIQ's interest name, e.g. Fitness & Yoga." }),
				defineField({ name: "topic", title: "Topic", type: "string", description: "Free text, e.g. skincare." }),
				defineField({ name: "language", title: "Language code", type: "string", description: "Two letters, e.g. hi for Hindi.", validation: (Rule) => Rule.regex(/^[a-z]{2}$/) }),
				defineField({ name: "minFollowers", title: "Minimum followers", type: "number" }),
				defineField({ name: "maxFollowers", title: "Maximum followers", type: "number" }),
				defineField({
					name: "tier",
					title: "Tier (tier pages only)",
					type: "string",
					options: { list: ["nano", "micro", "mid_tier", "macro", "mega"] },
				}),
				defineField({ name: "audienceLocation", title: "Audience location", type: "string" }),
				defineField({ name: "audienceLocationId", title: "Audience location id", type: "string" }),
				defineField({ name: "audienceLocationPercent", title: "Audience there, over (%)", type: "number", initialValue: 50 }),
				defineField({ name: "audienceInterest", title: "Audience interest", type: "string", hidden: instagramOnly }),
				defineField({ name: "audienceInterestPercent", title: "Audience with it, over (%)", type: "number", initialValue: 20, hidden: instagramOnly }),
				defineField({
					name: "accountType",
					title: "Account type",
					type: "string",
					hidden: instagramOnly,
					options: { list: [{ value: "CREATOR", title: "Creator" }, { value: "BUSINESS", title: "Business" }, { value: "PERSONAL", title: "Personal" }] },
				}),
				defineField({ name: "verified", title: "Verified accounts only", type: "boolean", initialValue: false }),
				defineField({
					name: "engagementFloor",
					title: "Minimum engagement rate (%)",
					type: "number",
					description: "Each follower size is also held to its own average.",
					validation: (Rule) => Rule.required().min(0),
				}),
				defineField({ name: "creatorsPerPage", title: "Creators per page", type: "number", initialValue: 10, validation: (Rule) => Rule.required().min(1).max(100) }),
			],
		}),
		defineField({
			name: "pinned",
			title: "Pinned creators",
			type: "array",
			group: "edits",
			readOnly: true,
			description: "Set in the Rankings screen.",
			of: [handleItem("pin", "Pin", [defineField({ name: "position", title: "Position", type: "number" })])],
		}),
		defineField({
			name: "removed",
			title: "Removed from this page",
			type: "array",
			group: "edits",
			readOnly: true,
			description: "Set in the Rankings screen.",
			of: [handleItem("removal", "Removal", [defineField({ name: "reason", title: "Why", type: "string" })])],
		}),
		defineField({ name: "approved", title: "Approved creators", type: "array", group: "edits", readOnly: true, of: [{ type: "string" }] }),
		defineField({ name: "reviewedAt", title: "Last reviewed", type: "datetime", group: "edits", readOnly: true }),
		defineField({ name: "editedAt", title: "Last hand edit", type: "datetime", group: "edits", readOnly: true, hidden: true }),
		defineField({
			name: "lastSync",
			title: "Last update from the Rankings service",
			type: "object",
			group: "edits",
			readOnly: true,
			fields: [
				defineField({ name: "at", title: "When", type: "datetime" }),
				defineField({ name: "message", title: "What happened", type: "string" }),
				defineField({ name: "error", title: "Problem", type: "string" }),
			],
		}),
	],
	orderings: [{ title: "Path", name: "path", by: [{ field: "path", direction: "asc" }] }],
	preview: {
		select: { title: "heading", path: "path", status: "status" },
		prepare: ({ title, path, status }) => ({
			title: title ?? path,
			subtitle: `${path ?? ""}${status === "hold" ? " · on hold" : status === "out_of_google" ? " · out of Google" : ""}`,
		}),
	},
});
