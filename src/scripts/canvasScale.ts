/**
 * Fits an app canvas to whatever width the page gives it, publishing the ratio as
 * `scale` on the canvas (and the card layer beside it). See `.wf-stage` / `.wf-strip-canvas` in
 * styles/app-tokens.css — which stays the only place canvas geometry is written,
 * since both widths are measured rather than hardcoded here.
 *
 * Done in JS because CSS can't be trusted with it: `tan(atan2(100cqw, 90rem))` is
 * the only way CSS divides two lengths, and Safari 26 misreads atan2's degrees as
 * radians whenever a container-query or viewport unit is involved. Every CSS route
 * (registered custom properties, `round()`, `zoom`, `transform: scale()`) resolves
 * through the same broken path.
 */

/** `[data-canvas-fit]` measures itself; `[data-canvas]` inside it is the canvas. */
const CONTAINER = "[data-canvas-fit]";

function fit(container: HTMLElement) {
	const canvas = container.querySelector<HTMLElement>("[data-canvas]");
	if (!canvas) return;

	const canvasWidth = parseFloat(getComputedStyle(canvas).width);
	// `offsetWidth`, not the painted rect: the landscape viewer rotates an ancestor a
	// quarter turn, and a rect would report that box's height instead.
	const containerWidth = container.offsetWidth;
	if (!canvasWidth || !containerWidth) return;

	// Written as `scale` on the elements that use it, not as a custom property on the
	// container: `--wf-scale` is inherited, so setting it restyled every descendant of
	// the hero mockup (~5,000 nodes) — a 650 ms long task on mobile. `scale` is not
	// inherited, so only these two boxes are invalidated.
	fitted.set(container, containerWidth);
	const ratio = String(containerWidth / canvasWidth);
	canvas.style.scale = ratio;
	const cardLayer = container.querySelector<HTMLElement>(".wf-card-layer");
	if (cardLayer) cardLayer.style.scale = ratio;
}

// Width is the only input that moves on its own: the root font-size is fluid above
// lg, but so is every container, so a font-size change arrives as a resize anyway.
//
// `observe()` always delivers one initial entry, straight after the fit() that
// init already did. Re-fitting then is pure cost: reading the canvas width forces
// a full layout of the mockup, and by that point the story's setup has dirtied it
// (~250 ms on a throttled phone). So an entry whose width we already fitted is skipped.
const fitted = new WeakMap<HTMLElement, number>();
const observer = new ResizeObserver((entries) => {
	for (const entry of entries) {
		const container = entry.target as HTMLElement;
		if (Math.round(entry.contentRect.width) === fitted.get(container)) continue;
		fit(container);
	}
});

function initCanvasScale() {
	document.querySelectorAll<HTMLElement>(CONTAINER).forEach((container) => {
		fit(container);
		observer.observe(container);
	});
}

initCanvasScale();
// Re-init after Astro view transitions / client-side swaps.
document.addEventListener("astro:page-load", initCanvasScale);
