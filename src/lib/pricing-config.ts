/**
 * The numbers the pricing panel runs on: Sanity's Pricing Page document where it has
 * a value, src/data/pricing.ts where it doesn't. The pricing page and the pricing
 * guide both render the panel, so both go through here and always agree.
 */
import {
	PRICING_TIERS,
	ANNUAL_BONUS_PCT,
	QUARTERLY_BONUS_PCT,
	PRICE_NOTE,
	type PricingTier,
	type BillingPeriodId,
} from "../data/pricing";
import type { PricingPageDoc } from "../sanity/lib/queries";

export interface PricingConfig {
	tiers: PricingTier[];
	/** Credits bonus (%) each billing period adds on top of the tier's. */
	periodBonus: Record<BillingPeriodId, number>;
	priceNote: string;
}

export function resolvePricingConfig(doc?: PricingPageDoc | null): PricingConfig {
	const tiers = doc?.tiers?.length
		? doc.tiers.map((t, i): PricingTier => {
				const fallback = PRICING_TIERS.find((d) => d.id === t.id) ?? PRICING_TIERS[i];
				return {
					id: t.id ?? fallback?.id ?? `tier-${i}`,
					name: t.name ?? fallback?.name ?? "",
					minSpend: t.minSpend ?? fallback?.minSpend ?? 0,
					minSpendUsd: t.minSpendUsd ?? fallback?.minSpendUsd ?? 0,
					bonusPct: t.bonusPct ?? fallback?.bonusPct ?? 0,
					custom: t.custom ?? fallback?.custom,
				};
			})
		: PRICING_TIERS;

	return {
		tiers,
		periodBonus: {
			monthly: 0,
			quarterly: doc?.quarterlyBonusPct ?? QUARTERLY_BONUS_PCT,
			annually: doc?.annualBonusPct ?? ANNUAL_BONUS_PCT,
		},
		priceNote: doc?.priceNote || PRICE_NOTE,
	};
}
