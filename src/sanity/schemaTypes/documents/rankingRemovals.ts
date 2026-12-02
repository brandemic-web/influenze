import { defineArrayMember, defineField, defineType } from "sanity";

/**
 * Singleton: creators kept off every ranking page (opt-outs, brand pages).
 * Edited from the Rankings screen; the Rankings service drops them at once
 * and every later refresh skips them.
 */
export default defineType({
	name: "rankingRemovals",
	title: "Removed From Every Ranking Page",
	type: "document",
	fields: [
		defineField({
			name: "creators",
			title: "Creators",
			type: "array",
			readOnly: true,
			description: "Set in the Rankings screen.",
			of: [
				defineArrayMember({
					type: "object",
					name: "removal",
					fields: [
						defineField({
							name: "plat",
							title: "Platform",
							type: "string",
							options: { list: [{ value: "IG", title: "Instagram" }, { value: "YT", title: "YouTube" }] },
						}),
						defineField({ name: "handle", title: "Handle", type: "string" }),
						defineField({ name: "reason", title: "Why", type: "string" }),
						defineField({ name: "addedAt", title: "Added", type: "datetime" }),
					],
					preview: {
						select: { handle: "handle", plat: "plat", reason: "reason" },
						prepare: ({ handle, plat, reason }) => ({ title: `@${handle}`, subtitle: [plat, reason].filter(Boolean).join(" · ") }),
					},
				}),
			],
		}),
		defineField({ name: "editedAt", title: "Last hand edit", type: "datetime", readOnly: true, hidden: true }),
	],
	preview: { prepare: () => ({ title: "Removed From Every Ranking Page" }) },
});
