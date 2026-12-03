/**
 * Pricing page content. Everything the panel shows derives from the monthly spend the
 * slider picks between SLIDER_MIN and SLIDER_MAX — see PricingPlans.astro.
 */

export interface PricingTier {
	/** Stable id, used as the tab value. */
	id: string;
	/** Tab label (rendered uppercase). */
	name: string;
	/**
	 * Inclusive lower bound of this tier's monthly spend, in ₹. The slider maps
	 * each adjacent pair of tiers to an equal-width track segment, so these
	 * thresholds set the tier boundaries but not the dot spacing.
	 */
	minSpend: number;
	/**
	 * This tier's entry monthly price in $. A separately set price, NOT a conversion
	 * of `minSpend`. Credits always follow the ₹ spend, so the same slider position
	 * grants the same credits in either currency.
	 */
	minSpendUsd: number;
	/** Bonus credits granted on top of spend, as a percentage. */
	bonusPct: number;
	/**
	 * When true this tier has no self-serve price: the panel swaps the
	 * price/credits/subscribe row for the "talk to us" block (see CUSTOM_PLAN).
	 */
	custom?: boolean;
}

export const PRICING_HEADING = {
	lead: "Plans That ",
	accent: "Fit How You Work",
	sub: "Tier updates as you drag",
};

/** Slider bounds in ₹. "₹1,000" → "₹1,00,000+". */
export const SLIDER_MIN = 1_000;
export const SLIDER_MAX = 100_000;

/**
 * Monthly spend selected on first paint: the bottom of the Starter tier, so
 * the panel opens on Starter at its entry price of ₹1,000.
 */
export const DEFAULT_SPEND = SLIDER_MIN;

/** Extra credits granted for paying annually, as a percentage. */
export const ANNUAL_BONUS_PCT = 7;

/** Extra credits granted for paying quarterly, as a percentage. */
export const QUARTERLY_BONUS_PCT = 3;

/**
 * PLACEHOLDER: the `minSpendUsd` values below are stand-ins until the real $ prices
 * are entered in Sanity (Pricing Page → Pricing tiers). Sanity wins when it has a value.
 */
export const PRICING_TIERS: PricingTier[] = [
	// Starter covers ₹1,000–₹20,000 (up to Growth's floor) at +5%.
	{ id: "starter", name: "Starter", minSpend: SLIDER_MIN, minSpendUsd: 12, bonusPct: 5 },
	// Growth is the one tier Figma pins down: ₹22,000 → 24,200 = +10%.
	{ id: "growth", name: "Growth", minSpend: 20_000, minSpendUsd: 240, bonusPct: 10 },
	{ id: "scale", name: "Scale", minSpend: 50_000, minSpendUsd: 600, bonusPct: 15 },
	{
		id: "enterprise",
		name: "Enterprise",
		minSpend: SLIDER_MAX,
		minSpendUsd: 1_200,
		bonusPct: 30,
		custom: true,
	},
];

export type BillingPeriodId = "monthly" | "quarterly" | "annually";

/** The billing switch. `word` completes "Billed ₹X ___ + Taxes". */
export const BILLING_PERIODS: { id: BillingPeriodId; label: string; months: number; word: string }[] = [
	{ id: "monthly", label: "Monthly", months: 1, word: "monthly" },
	{ id: "quarterly", label: "Quarterly", months: 3, word: "quarterly" },
	{ id: "annually", label: "Annually", months: 12, word: "annually" },
];

/**
 * Copy for the Enterprise tier, which quotes instead of pricing.
 */
export const CUSTOM_PLAN = {
	priceLabel: "Custom",
	priceSuffix: "/mo",
	note: "Quoted to your usage + Taxes",
	creditsCaption: "Credits/mo and up",
	/** Qualifier pill — the one thing that gates this tier. */
	badge: "For larger teams",
	ctaLabel: "Get in Touch",
	contactEmail: "harsh@dotme.in",
	contactSubject: "Enterprise plan enquiry",
};

export const PRICE_NOTE = "Billed monthly + Taxes";
export const ANNUAL_LABEL = "Pay Annually:";
export const CREDITS_ROLLOVER = "Unused credits roll over";
export const SUBSCRIBE_LABEL = "Subscribe";

/** Features every tier includes, rendered as a two-column checklist. */
export const PLAN_FEATURES = [
	"450M+ Profile Database",
	"AI-Driven Parameter Search",
	"Profile Analytics",
	"Bulk Import and Export",
	"Profile contact details",
	"Custom Lists",
	"Sharing",
	"All Social Platform Access",
];

export interface CreditCost {
	label: string;
	detail: string;
	cost: string;
	/** Explanation revealed on hover/focus of the row's info icon. */
	tooltip: string;
}

/** Per-action credit costs, shared across all tiers. */
export const CREDIT_COSTS: CreditCost[] = [
	{
		label: "Direct search",
		detail: "1 result",
		cost: "5 Credits",
		tooltip:
			"5 credits are deducted for each creator/account in the analyzed results.",
	},
	{
		label: "Profile analytics unlock",
		detail: "",
		cost: "50 Credits",
		tooltip:
			"50 credits are deducted for every creator/account media kit unlocked.",
	},
	{
		label: "Contact detail unlock",
		detail: "",
		cost: "5 Credits",
		tooltip:
			"5 credits are deducted for every creator/account contact details unlocked.",
	},
];
