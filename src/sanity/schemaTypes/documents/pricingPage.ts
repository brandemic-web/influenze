import { defineField, defineType } from "sanity";

/**
 * Singleton — content for /pricing. Mirrors src/data/pricing.ts: the heading,
 * the four tiers driving the slider, the "included in every plan" checklist,
 * and the per-credit-action cost table. The slider's own math (stop
 * positions, step size) stays in code — this only covers editorial content
 * and the numbers a non-engineer should be able to update.
 */
export default defineType({
	name: "pricingPage",
	title: "Pricing Page",
	type: "document",
	groups: [
		{ name: "heading", title: "Heading & Slider" },
		{ name: "tiers", title: "Pricing Tiers" },
		{ name: "planDetails", title: "Plan Features & Credits" },
		{ name: "useCases", title: "Use Cases" },
	],
	fields: [
		defineField({ name: "seo", title: "SEO", type: "seo" }),
		defineField({
			name: "scripts",
			title: "Page scripts",
			description: "Injected after the site-wide global scripts, only on this page.",
			type: "customScripts",
		}),
		defineField({
			name: "heading",
			title: "Heading",
			type: "object",
			group: "heading",
			fields: [
				defineField({ name: "lead", title: "Lead text", type: "string" }),
				defineField({ name: "accent", title: "Accent text", type: "string" }),
				defineField({ name: "sub", title: "Subheading", type: "string" }),
			],
		}),
		defineField({
			name: "sliderRange",
			title: "Slider range (₹)",
			description: "Not used by the page: the slider runs from the first tier's entry price to the last tier's. Edit those under Pricing tiers.",
			type: "object",
			group: "heading",
			fields: [
				defineField({ name: "min", title: "Minimum monthly spend", type: "number" }),
				defineField({ name: "max", title: "Maximum monthly spend", type: "number" }),
			],
		}),
		defineField({
			name: "tiers",
			group: "tiers",
			title: "Pricing tiers",
			type: "array",
			validation: (Rule) => Rule.min(2),
			of: [
				{
					type: "object",
					name: "tier",
					fields: [
						defineField({ name: "id", title: "ID (stable, lowercase)", type: "string" }),
						defineField({ name: "name", title: "Name", type: "string" }),
						defineField({
							name: "minSpend",
							title: "Entry monthly price (₹ INR)",
							type: "number",
							description: "Inclusive lower bound of this tier's spend range, in rupees. Credits are always worked out from this ₹ figure.",
						}),
						defineField({
							name: "minSpendUsd",
							title: "Entry monthly price ($ USD)",
							type: "number",
							description: "The price shown to USD visitors at this tier's entry point. Set it directly — it is not converted from the ₹ price. Prices between tiers are spread along the same slider position.",
						}),
						defineField({
							name: "bonusPct",
							title: "Bonus credits (%)",
							type: "number",
							initialValue: 0,
						}),
						defineField({
							name: "custom",
							title: "Custom / quote-only plan",
							type: "boolean",
							description: 'When on, this tier has no self-serve price and shows the "talk to us" panel instead (e.g. Enterprise).',
							initialValue: false,
						}),
					],
					preview: {
						select: { title: "name", inr: "minSpend", usd: "minSpendUsd" },
						prepare: ({ title, inr, usd }) => ({
							title,
							subtitle: inr ? `₹${inr}+${usd ? ` · $${usd}+` : ""}` : undefined,
						}),
					},
				},
			],
		}),
		defineField({
			name: "quarterlyBonusPct",
			title: "Quarterly billing bonus credits (%)",
			type: "number",
			group: "tiers",
		}),
		defineField({
			name: "annualBonusPct",
			title: "Annual billing bonus credits (%)",
			type: "number",
			group: "tiers",
		}),
		defineField({
			name: "customPlan",
			title: "Custom plan (quote panel) copy",
			type: "object",
			group: "tiers",
			fields: [
				defineField({ name: "priceLabel", title: "Price label", type: "string" }),
				defineField({ name: "priceSuffix", title: "Price suffix", type: "string" }),
				defineField({ name: "note", title: "Note under price", type: "string" }),
				defineField({ name: "creditsCaption", title: "Credits caption", type: "string" }),
				defineField({ name: "badge", title: "Qualifier badge", type: "string" }),
				defineField({ name: "ctaLabel", title: "CTA label", type: "string" }),
				defineField({ name: "contactEmail", title: "Contact email", type: "string" }),
				defineField({ name: "contactSubject", title: "Contact email subject", type: "string" }),
			],
		}),
		defineField({
			name: "priceNote",
			title: "Price note (e.g. \"Billed monthly + Taxes\")",
			type: "string",
			group: "tiers",
		}),
		defineField({
			name: "planFeatures",
			title: "Included in every plan",
			type: "array",
			group: "planDetails",
			of: [{ type: "string" }],
		}),
		defineField({
			name: "creditCosts",
			title: "How credits work",
			type: "array",
			group: "planDetails",
			of: [
				{
					type: "object",
					name: "creditCost",
					fields: [
						defineField({ name: "label", title: "Label", type: "string" }),
						defineField({ name: "detail", title: "Detail (e.g. \"1 result\")", type: "string" }),
						defineField({ name: "cost", title: "Cost (e.g. \"5 Credits\")", type: "string" }),
						defineField({ name: "tooltip", title: "Tooltip explanation", type: "text", rows: 2 }),
					],
					preview: { select: { title: "label", subtitle: "cost" } },
				},
			],
		}),
		defineField({
			name: "useCasesSplit",
			title: "Use cases (Brands / Agencies split)",
			description: "The 'Use cases for brands and agencies' block below the pricing panel.",
			type: "array",
			group: "useCases",
			of: [
				{
					type: "object",
					name: "useCaseColumn",
					fields: [
						defineField({ name: "title", title: "Column title", type: "string" }),
						defineField({
							name: "points",
							title: "Points",
							type: "array",
							of: [{ type: "string" }],
						}),
					],
					preview: { select: { title: "title" } },
				},
			],
		}),
	],
	preview: {
		prepare: () => ({ title: "Pricing Page" }),
	},
});
