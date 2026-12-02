import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";

gsap.registerPlugin(ScrollToPlugin);

/**
 * Eases in-page "#section" links to their target with GSAP instead of jumping.
 * The address bar keeps the bare page URL (like scroll-link.ts), the target's
 * `scroll-margin-top` clears the fixed header, and reduced-motion visitors get
 * the plain jump. Any wheel, touch or key press by the visitor stops the glide.
 */
const INTERRUPTS = ["wheel", "touchstart", "keydown"] as const;

function glideTo(target: HTMLElement) {
	const offsetY = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
	const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	const settle = () => {
		INTERRUPTS.forEach((type) => window.removeEventListener(type, stop));
		// Move keyboard focus with the view, without a second scroll.
		if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
		target.focus({ preventScroll: true });
	};
	const stop = () => {
		gsap.killTweensOf(window);
		settle();
	};

	if (reduce) {
		window.scrollTo(0, target.getBoundingClientRect().top + window.scrollY - offsetY);
		settle();
		return;
	}

	INTERRUPTS.forEach((type) => window.addEventListener(type, stop, { passive: true, once: true }));
	gsap.to(window, {
		scrollTo: { y: target, offsetY, autoKill: false },
		duration: 1,
		ease: "power3.inOut",
		overwrite: true,
		onComplete: settle,
	});
}

function init() {
	if (document.documentElement.dataset.smoothAnchors) return;
	document.documentElement.dataset.smoothAnchors = "true";

	document.addEventListener("click", (event) => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
		const hash = link?.getAttribute("href");
		if (!link || !hash || hash === "#" || link.target === "_blank") return;

		let target: HTMLElement | null = null;
		try {
			target = document.querySelector<HTMLElement>(hash);
		} catch {
			return; // not a valid selector: leave the browser to handle it
		}
		if (!target) return;

		event.preventDefault();
		glideTo(target);
	});
}

init();
document.addEventListener("astro:page-load", init);
