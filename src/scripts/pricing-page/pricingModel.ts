/**
 * Pure helpers shared by PricingPlans.astro (server render) and pricingPlans.ts
 * (client updates), so first paint and every drag run the same maths.
 *
 * The slider is a SEGMENTED scale: the four tier dots sit evenly along the track and
 * each adjacent pair owns one equal-width segment, with spend interpolating linearly
 * within it. A linear spend scale would bunch the three lower dots into the first 40%.
 */

import { PRICING_TIERS, type PricingTier } from "../../data/pricing";

export type Currency = "INR" | "USD";

/** Spend is snapped to this increment while dragging, in ₹. */
export const SPEND_STEP = 1_000;

/** Clamp a number to the inclusive [min, max] range. */
export function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/** Credit amounts: plain western grouping, the same in either currency. */
const GROUPED = new Intl.NumberFormat("en-US");

export function formatAmount(value: number): string {
	return GROUPED.format(Math.round(value));
}

/** Prices group the way each currency's readers expect: ₹1,00,000 and $1,200. */
const PRICE_FORMATS: Record<Currency, Intl.NumberFormat> = {
	INR: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }),
	USD: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }),
};

export function formatPrice(value: number, currency: Currency = "INR"): string {
	return PRICE_FORMATS[currency].format(Math.round(value));
}

/**
 * Track stop positions (percent), one per tier: the first tab's left edge, then the
 * midpoint of each gap between adjacent tabs, so a dot reads as sitting *between*
 * two tiers. Derived from four equal columns with a 0.75rem gap — keep in step with
 * the tablist's `lg:grid-cols-4` and `gap-3`. The rail runs on past Enterprise's dot,
 * since everything beyond ₹1,00,000 is quoted rather than priced.
 */
export const STOP_POSITIONS = [0, 24.66, 50, 75.34];

/** How many leading stops render a visible dot — every tier, including Enterprise. */
export const VISIBLE_DOTS = 4;

/**
 * Where the last dot sits. The rail runs on past it, and that whole stretch maps
 * to the same top spend — it exists so the handle stays draggable past the last
 * tier rather than jamming against it.
 *
 * Note this is a *position* concept only. Whether the panel prices or quotes is
 * decided by the tier (`custom`), which Enterprise reaches at the dot itself.
 */
export const LAST_DOT_POS = STOP_POSITIONS[STOP_POSITIONS.length - 1];

/** Is this position in the flat stretch past the last dot? */
export function isPastLastDot(pos: number): boolean {
	return pos > LAST_DOT_POS;
}

/**
 * Which stop the upper price caption labels. Kept separate from VISIBLE_DOTS so
 * adding or removing a dot does not move the caption: it belongs to Scale, whose
 * "₹50,000+" reads as the top of the self-serve range.
 */
export const CAPTION_STOP = 2;

/** Stop positions (percent along the track), one per tier. */
export function stopPositions(tiers: PricingTier[] = PRICING_TIERS): number[] {
	// Fall back to even spacing if the tier list ever stops matching the
	// hand-measured Figma stops, so the slider still spans the whole track.
	if (tiers.length === STOP_POSITIONS.length) return STOP_POSITIONS;
	const last = tiers.length - 1;
	return tiers.map((_, i) => (last === 0 ? 0 : (i / last) * 100));
}

/** Percent along the track → monthly spend in ₹, snapped to SPEND_STEP. */
export function spendFromPos(
	pos: number,
	tiers: PricingTier[] = PRICING_TIERS,
): number {
	const stops = stopPositions(tiers);
	const p = clamp(pos, 0, 100);

	// Walk to the segment containing `p`. The final stop has no segment of its
	// own, hence stops.length - 1.
	for (let i = 0; i < stops.length - 1; i++) {
		const from = stops[i];
		const to = stops[i + 1];
		if (p > to) continue;

		const span = to - from || 1;
		const t = (p - from) / span;
		const spend =
			tiers[i].minSpend + t * (tiers[i + 1].minSpend - tiers[i].minSpend);
		return clamp(
			Math.round(spend / SPEND_STEP) * SPEND_STEP,
			tiers[0].minSpend,
			tiers[tiers.length - 1].minSpend,
		);
	}
	return tiers[tiers.length - 1].minSpend;
}

/** Monthly spend in ₹ → percent along the track (inverse of spendFromPos). */
export function posFromSpend(
	spend: number,
	tiers: PricingTier[] = PRICING_TIERS,
): number {
	const stops = stopPositions(tiers);
	const value = clamp(spend, tiers[0].minSpend, tiers[tiers.length - 1].minSpend);

	for (let i = 0; i < tiers.length - 1; i++) {
		const lo = tiers[i].minSpend;
		const hi = tiers[i + 1].minSpend;
		if (value > hi) continue;

		const span = hi - lo || 1;
		return stops[i] + ((value - lo) / span) * (stops[i + 1] - stops[i]);
	}
	return 100;
}

/**
 * Index of the tier a given spend falls into: the highest tier whose
 * `minSpend` the spend has reached.
 */
export function tierIndexFromSpend(
	spend: number,
	tiers: PricingTier[] = PRICING_TIERS,
): number {
	let index = 0;
	tiers.forEach((tier, i) => {
		if (spend >= tier.minSpend) index = i;
	});
	return index;
}

/**
 * The $ price at a given ₹ spend: the same point along the same tier segment, read off
 * the tiers' own $ entry prices. `spend` stays the ₹ figure because credits are
 * granted against it in both currencies.
 */
export function usdPriceFor(
	spend: number,
	tiers: PricingTier[] = PRICING_TIERS,
): number {
	for (let i = 0; i < tiers.length - 1; i++) {
		const lo = tiers[i].minSpend;
		const hi = tiers[i + 1].minSpend;
		if (spend > hi) continue;
		const t = (clamp(spend, lo, hi) - lo) / (hi - lo || 1);
		return Math.round(
			tiers[i].minSpendUsd + t * (tiers[i + 1].minSpendUsd - tiers[i].minSpendUsd),
		);
	}
	return tiers[tiers.length - 1].minSpendUsd;
}

/** Monthly price shown for a ₹ spend, in the chosen currency. */
export function priceFor(
	spend: number,
	currency: Currency,
	tiers: PricingTier[] = PRICING_TIERS,
): number {
	return currency === "USD" ? usdPriceFor(spend, tiers) : spend;
}

/** Credits granted for a spend, including the tier bonus and any billing-period bonus (%). */
export function creditsFor(
	spend: number,
	tier: PricingTier,
	periodBonusPct = 0,
): number {
	return Math.round(spend * (1 + (tier.bonusPct + periodBonusPct) / 100));
}

/** "(+10% bonus)" caption under the credits figure. */
export function bonusLabel(tier: PricingTier, periodBonusPct = 0): string {
	const bonus = tier.bonusPct + periodBonusPct;
	return bonus > 0 ? `Credits/mo (+${bonus}% bonus)` : "Credits/mo";
}
