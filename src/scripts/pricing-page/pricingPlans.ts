/**
 * Client-side behaviour for the pricing panel (PricingPlans.astro). Per-panel state — the
 * selected monthly spend and the billing period — changed by dragging the handle,
 * clicking a tab or dot, arrow keys, or the billing switch. Everything visible is
 * recomputed from it by `render()`, using pricingModel.ts so first paint and drag agree.
 *
 * The ₹/$ currency is page-wide, not per panel: it lives on <html data-currency>, which
 * the inline script in PricingPlans.astro sets before first paint. The switch here
 * changes it, remembers a manual pick in localStorage (a manual pick always beats
 * detection), and tells every panel through an "influenze:currency" event.
 *
 * Entirely data-attribute driven: tier data arrives in `data-tiers` and the hooks are
 * documented in PricingPlans.astro.
 */

import type { PricingTier, BillingPeriodId } from "../../data/pricing";
import {
	SPEND_STEP,
	clamp,
	spendFromPos,
	posFromSpend,
	isPastLastDot,
	tierIndexFromSpend,
	creditsFor,
	bonusLabel,
	formatPrice,
	formatAmount,
	priceFor,
	type Currency,
} from "./pricingModel";

interface PanelConfig {
	periodBonus: Record<BillingPeriodId, number>;
	priceNote: string;
	periods: { id: BillingPeriodId; label: string; months: number; word: string }[];
}

interface DetectedCurrency {
	currency: Currency;
	source: "saved" | "manual" | "auto";
}

declare global {
	interface Window {
		/** Defined by the inline script in PricingPlans.astro. */
		influenzeCurrency?: {
			key: string;
			detect: () => DetectedCurrency;
			apply: (result: DetectedCurrency) => void;
		};
	}
}

const CURRENCY_EVENT = "influenze:currency";

/** The page's current currency, as the inline script (or the switch) last set it. */
function currentCurrency(): Currency {
	return document.documentElement.dataset.currency === "USD" ? "USD" : "INR";
}

/** Visitor clicked ₹ or $: switch the page and remember it where the browser allows. */
function chooseCurrency(currency: Currency): void {
	const api = window.influenzeCurrency;
	try {
		window.localStorage.setItem(api?.key ?? "influenze-currency", currency);
	} catch {
		// Storage blocked: the choice still holds for this page.
	}
	const result: DetectedCurrency = { currency, source: "manual" };
	if (api) api.apply(result);
	else document.documentElement.dataset.currency = currency;
	document.dispatchEvent(new Event(CURRENCY_EVENT));
}

/** "Auto-detect": forget the saved choice and run the detection rules again. */
function resetCurrency(): void {
	const api = window.influenzeCurrency;
	if (!api) return;
	try {
		window.localStorage.removeItem(api.key);
	} catch {
		// Nothing was saved if storage is blocked.
	}
	api.apply(api.detect());
	document.dispatchEvent(new Event(CURRENCY_EVENT));
}

function initPanel(panel: HTMLElement): void {
	const tiers: PricingTier[] = JSON.parse(panel.dataset.tiers ?? "[]");
	if (!tiers.length) return;

	const tabs = Array.from(panel.querySelectorAll<HTMLButtonElement>("[data-tab]"));
	const dots = Array.from(panel.querySelectorAll<HTMLButtonElement>("[data-dot]"));
	const track = panel.querySelector<HTMLElement>("[data-track]");
	const fill = panel.querySelector<HTMLElement>("[data-fill]");
	const handle = panel.querySelector<HTMLElement>("[data-handle]");
	const bodies = Array.from(panel.querySelectorAll<HTMLElement>("[data-panel]"));
	const periodBtns = Array.from(
		panel.querySelectorAll<HTMLButtonElement>("[data-period-btn]"),
	);
	const currencyBtns = Array.from(
		panel.querySelectorAll<HTMLButtonElement>("[data-currency-btn]"),
	);
	const autoBtn = panel.querySelector<HTMLButtonElement>("[data-currency-auto]");
	const config: PanelConfig = JSON.parse(panel.dataset.config ?? "{}");

	const min = tiers[0].minSpend;
	const max = tiers[tiers.length - 1].minSpend;

	let spend = Number(panel.dataset.defaultSpend ?? min);
	let period: BillingPeriodId = "monthly";

	/**
	 * The handle's position is its own state, not something derived from `spend`.
	 * Past the last dot every position maps to the same top spend, so deriving it
	 * would snap the handle back to that dot the moment you let go — the whole
	 * stretch has to stay reachable.
	 */
	let pos = posFromSpend(spend, tiers);

	// Elements whose CSS transition is suspended while dragging so the bolt
	// tracks the pointer 1:1, then restored so the snap animates.
	const animated = [handle, fill].filter(
		(el): el is HTMLElement => el !== null,
	);

	/** Write a derived value into every element bound to `key`. */
	function setField(key: string, value: string): void {
		panel
			.querySelectorAll<HTMLElement>(`[data-field="${key}"]`)
			.forEach((el) => (el.textContent = value));
	}

	/** Like setField, for the per-currency copies: `value` gets each copy's currency. */
	function setCurrencyField(key: string, value: (currency: Currency) => string): void {
		panel
			.querySelectorAll<HTMLElement>(`[data-field="${key}"][data-cur]`)
			.forEach((el) => (el.textContent = value(el.dataset.cur as Currency)));
	}

	/** "Billed ₹3,000 quarterly + Taxes" — monthly keeps the page's own note. */
	function billedNote(currency: Currency): string {
		const active = config.periods?.find((p) => p.id === period);
		if (!active || active.months === 1) return config.priceNote;
		const amount = priceFor(spend, currency, tiers) * active.months;
		return `Billed ${formatPrice(amount, currency)} ${active.word} + Taxes`;
	}

	/** Repaint the whole panel from the current `pos` / `spend` / `period` state. */
	function render(movePosition = true): void {
		const index = tierIndexFromSpend(spend, tiers);
		const tier = tiers[index];
		// Quoting is keyed off the tier's `custom` flag, not handle position —
		// reaching Enterprise's own dot (₹1,00,000) already quotes, matching
		// first paint's `initialTier.custom` check in PricingPlans.astro.
		const quoting = tier.custom === true;

		if (movePosition) moveTo(pos);

		tabs.forEach((tab, i) =>
			tab.setAttribute("aria-selected", i === index ? "true" : "false"),
		);

		bodies.forEach((body) => {
			const wanted = quoting ? "custom" : "price";
			body.hidden = body.dataset.panel !== wanted;
		});

		// Credits follow the ₹ spend and are not currency-formatted, so they are
		// identical in ₹ and $; only the prices below change with the currency.
		const periodBonus = config.periodBonus?.[period] ?? 0;
		setCurrencyField("price", (c) => formatPrice(priceFor(spend, c, tiers), c));
		setCurrencyField("note", billedNote);
		setField("credits", formatAmount(creditsFor(spend, tier, periodBonus)));
		setField("creditsBonus", bonusLabel(tier, periodBonus));

		periodBtns.forEach((btn) =>
			btn.setAttribute(
				"aria-checked",
				btn.dataset.periodBtn === period ? "true" : "false",
			),
		);

		if (handle) {
			const currency = currentCurrency();
			handle.setAttribute("aria-valuenow", String(spend));
			handle.setAttribute(
				"aria-valuetext",
				quoting
					? `${formatPrice(priceFor(max, currency, tiers), currency)} or more per month — ${tier.name}, custom plan`
					: `${formatPrice(priceFor(spend, currency, tiers), currency)} per month — ${tier.name}`,
			);
		}
	}

	/** Move handle/fill to an arbitrary percent, without changing `spend`. */
	function moveTo(pos: number): void {
		if (fill) fill.style.width = `${pos}%`;
		if (handle) handle.style.left = `${pos}%`;
	}

	/**
	 * Commit a position. Inside the priced range the position snaps to the
	 * stepped spend it represents; past the last dot it is kept as dropped.
	 */
	function setPos(next: number, movePosition = true): void {
		pos = clamp(next, 0, 100);
		spend = spendFromPos(pos, tiers);
		if (!isPastLastDot(pos)) pos = posFromSpend(spend, tiers);
		render(movePosition);
	}

	/** Commit a new spend value and repaint. */
	function setSpend(value: number, movePosition = true): void {
		spend = clamp(Math.round(value), min, max);
		pos = posFromSpend(spend, tiers);
		render(movePosition);
	}

	// ── Tabs and dots: jump to a tier's minimum spend ──────────────────────
	const selectTier = (i: number) => setSpend(tiers[i].minSpend);

	tabs.forEach((tab, i) => tab.addEventListener("click", () => selectTier(i)));
	dots.forEach((dot, i) => dot.addEventListener("click", () => selectTier(i)));

	// Left/Right arrows move between tabs, matching tablist conventions.
	tabs.forEach((tab, i) => {
		tab.addEventListener("keydown", (e) => {
			const delta =
				e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
			if (!delta) return;
			e.preventDefault();
			const to = clamp(i + delta, 0, tabs.length - 1);
			tabs[to].focus();
			selectTier(to);
		});
	});

	// ── Bolt handle: drag anywhere along the track ─────────────────────────
	if (handle && track) {
		let dragging = false;

		/** Pointer clientX → percent (0–100) along the track, clamped. */
		const posFromClientX = (clientX: number): number => {
			const rect = track.getBoundingClientRect();
			if (rect.width === 0) return 0;
			return clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
		};

		/**
		 * During a drag the handle follows the pointer exactly (so it never lags
		 * behind the finger) while the readouts update from the snapped spend —
		 * hence `movePosition = false`.
		 */
		const dragTo = (clientX: number): void => {
			const next = posFromClientX(clientX);
			moveTo(next);
			setPos(next, false);
		};

		const onPointerMove = (e: PointerEvent) => {
			if (!dragging) return;
			e.preventDefault();
			dragTo(e.clientX);
		};

		/** Tear down the active drag: restore transitions and drop listeners. */
		const stopDragging = (): void => {
			dragging = false;
			animated.forEach((el) => (el.style.transition = ""));
			window.removeEventListener("pointermove", onPointerMove);
			window.removeEventListener("pointerup", onPointerUp);
			window.removeEventListener("pointercancel", onPointerCancel);
		};

		const onPointerUp = (e: PointerEvent) => {
			if (!dragging) return;
			stopDragging();
			// Settle the handle: inside the priced range it snaps to its stepped
			// spend, past the last dot it stays exactly where it was dropped.
			setPos(posFromClientX(e.clientX));
		};

		// The OS can cancel an in-progress touch drag (edge-swipe-back,
		// pull-to-refresh, multi-touch) — no pointerup follows, so clean up here
		// too and settle on whatever spend the drag last produced, or the drag
		// would stick and the handle would chase every later pointer move.
		const onPointerCancel = () => {
			if (!dragging) return;
			stopDragging();
			setSpend(spend);
		};

		handle.addEventListener("pointerdown", (e) => {
			e.preventDefault();
			dragging = true;
			animated.forEach((el) => (el.style.transition = "none"));
			dragTo(e.clientX);
			window.addEventListener("pointermove", onPointerMove);
			window.addEventListener("pointerup", onPointerUp);
			window.addEventListener("pointercancel", onPointerCancel);
		});

		// Clicking the rail itself jumps the handle there, like a native range.
		track.addEventListener("pointerdown", (e) => {
			if (e.target !== track) return;
			setPos(posFromClientX(e.clientX));
		});

		handle.addEventListener("keydown", (e) => {
			const step =
				e.key === "ArrowRight" || e.key === "ArrowUp"
					? SPEND_STEP
					: e.key === "ArrowLeft" || e.key === "ArrowDown"
						? -SPEND_STEP
						: 0;
			if (!step) return;
			e.preventDefault();
			// Stepping back off the flat stretch lands on the last dot; stepping
			// again from there drops below it into the priced range.
			if (isPastLastDot(pos) && step < 0) setSpend(max);
			else setSpend(spend + step);
		});
	}

	// ── Billing switch: quarterly / annual add a credits bonus on the tier's ──
	periodBtns.forEach((btn, i) => {
		btn.addEventListener("click", () => {
			period = btn.dataset.periodBtn as BillingPeriodId;
			render();
		});
		// Radio-group arrows: move the selection and the focus together.
		btn.addEventListener("keydown", (e) => {
			const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
			if (!delta) return;
			e.preventDefault();
			const next = periodBtns[clamp(i + delta, 0, periodBtns.length - 1)];
			next.focus();
			next.click();
		});
	});

	// ── Currency switch: the page-wide ₹/$ choice, mirrored into every panel ─
	function syncCurrency(): void {
		const currency = currentCurrency();
		currencyBtns.forEach((btn) =>
			btn.setAttribute(
				"aria-checked",
				btn.dataset.currencyBtn === currency ? "true" : "false",
			),
		);
		render(false);
	}

	currencyBtns.forEach((btn, i) => {
		btn.addEventListener("click", () =>
			chooseCurrency(btn.dataset.currencyBtn as Currency),
		);
		btn.addEventListener("keydown", (e) => {
			const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
			if (!delta) return;
			e.preventDefault();
			const next = currencyBtns[clamp(i + delta, 0, currencyBtns.length - 1)];
			next.focus();
			next.click();
		});
	});
	autoBtn?.addEventListener("click", resetCurrency);
	document.addEventListener(CURRENCY_EVENT, syncCurrency);
	syncCurrency();

	// The initial handle position and readouts are rendered server-side from
	// DEFAULT_SPEND via the same helpers, so no initial render() is needed.
}

/** Wire up every pricing panel on the page. */
export function initPricingPlans(): void {
	document
		.querySelectorAll<HTMLElement>("[data-plan-panel]")
		.forEach(initPanel);
}
