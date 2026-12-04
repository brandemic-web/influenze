import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { addToListDialog } from "./beats/addToListDialog";
import { analyzeLookalike } from "./beats/analyzeLookalike";
import { compareMode } from "./beats/compareMode";
import { leaveCompare } from "./beats/leaveCompare";
import { exportFlow } from "./beats/exportFlow";
import { listDetail } from "./beats/listDetail";
import { mediaKitTab } from "./beats/mediaKitTab";
import { myLists } from "./beats/myLists";
import { openCreator } from "./beats/openCreator";
import { openFromResults } from "./beats/openFromResults";
import { openShortlist } from "./beats/openShortlist";
import { shareModal } from "./beats/shareModal";
import { shortlistSelect } from "./beats/shortlistSelect";
import { createPointer } from "./utils/pointer";
import { restart } from "./beats/restart";
import { resultsList } from "./beats/resultsList";
import { holdForSpan, spotlight } from "./utils/spotlight";
import { storyCards, type StoryMark } from "../../../data/workflowCards";
import { LANDSCAPE_CLOSE, LANDSCAPE_OPEN } from "../../landscape-viewer";

gsap.registerPlugin(ScrollTrigger);

/**
 * Composes the hero mockup's fifteen beats into one timeline. A beat returns null
 * when its markup is missing and is skipped; nothing here is load-bearing for
 * layout, so a failure leaves the hero static.
 *
 * Beat order, cast and per-beat reasoning: components/app/APP-SPEC.md.
 */

function initWorkflow(mockup: HTMLElement) {
	if (mockup.dataset.wfReady === "true") return;
	mockup.dataset.wfReady = "true";

	const stage = mockup.querySelector<HTMLElement>(".wf-stage");
	const pointerEl = mockup.querySelector<HTMLElement>("[data-wf-pointer]");
	if (!stage || !pointerEl) return;

	// The layers beats move between, by story step. 2 is skipped: beat 1 builds the
	// search inside step 1 rather than cutting to a filled-in copy of it.
	//
	// The shortlist is visited once, on the way in: the story promotes the creator
	// from the panel it opened them in, so it never walks back to the list of rows.
	// With the Sanity toggle off, 4–6 are not rendered at all.
	const shortlistFlow = mockup.dataset.wfFlow === "shortlist";
	const layer = (step: number) => mockup.querySelector<HTMLElement>(`[data-wf-screen="${step}"]`);
	const detour = {
		shortlistAdd: layer(4),
		shortlists: layer(5),
		shortlist: layer(6),
	};
	if (shortlistFlow && !Object.values(detour).every(Boolean)) return;
	const shortlistScreen = detour as { [K in keyof typeof detour]: HTMLElement };

	const found = {
		analyze: layer(1),
		results: layer(3),
		profile: layer(7),
		kit: layer(8),
		listAdd: layer(9),
		lists: layer(10),
		list: layer(11),
		compare: layer(12),
		exportDialog: layer(13),
		exported: layer(14),
		share: layer(15),
	};
	if (!Object.values(found).every(Boolean)) return;
	const screen = found as { [K in keyof typeof found]: HTMLElement };

	// Reduced motion gets one static frame. The results say more about the product
	// than screen 1's empty search, and the story has no natural last frame.
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
		screen.analyze.removeAttribute("data-wf-active");
		screen.results.setAttribute("data-wf-active", "");
		return;
	}

	const pointer = createPointer(stage, pointerEl);
	// The story ends where it began, so it loops. Every beat winds its own screen
	// back as it plays — that is what makes a second pass identical to the first.
	// Plays once. The story ends where it began, so the last frame is the first —
	// the "Play Now" button is what offers a second pass, rather than an endless loop.
	const master = gsap.timeline({
		paused: true,
		onComplete: () => {
			ended = true;
			toggle?.setAttribute("data-ended", "");
			toggle?.setAttribute("aria-label", "Play the walkthrough again");
			// Read by AppShell's blur rule — the visible screen at this point is
			// Analyze (screen 1), which `restart` has already handed back.
			mockup.setAttribute("data-wf-ended", "");
		},
	});
	// Declared before the timeline so its onComplete can close over them; both are
	// only ever read after the story has been playing, so the temporal gap is safe.
	let ended = false;
	let userPaused = false;
	const toggle = mockup.querySelector<HTMLButtonElement>("[data-wf-play-toggle]");
	(window as any).__wf = () => ({ master, beats, beatStart, beatEnd });

	// Beat 1 hands back its rail reset too: beat 16 reveals screen 1 at the loop
	// point and has to wind it back before it comes into view.
	const analyze = analyzeLookalike(screen.analyze, pointer);

	// Beats 3–6 are the shortlist detour. Off, they stay in the list as nulls, so
	// every later beat keeps its number and the cards' marks still resolve.
	const detourBeats = shortlistFlow
		? [
				shortlistSelect({ screen: screen.results }, pointer),
				// Opens on List like the app, then crosses to ShortList for the free save.
				addToListDialog(
					{ from: screen.results, to: shortlistScreen.shortlistAdd, switchTo: "shortlist" },
					pointer
				),
				// The nav link lands on Lists, so this stop crosses to ShortLists itself.
				myLists(
					{ from: shortlistScreen.shortlistAdd, to: shortlistScreen.shortlists, switchTo: "shortlist" },
					pointer
				),
				openShortlist({ from: shortlistScreen.shortlists, to: shortlistScreen.shortlist }, pointer),
			]
		: [null, null, null, null];

	const beats = [
		analyze?.timeline,
		resultsList({ from: screen.analyze, to: screen.results }, pointer),
		...detourBeats,
		shortlistFlow
			? openCreator({ from: shortlistScreen.shortlist, to: screen.profile }, pointer)
			: openFromResults({ from: screen.results, to: screen.profile }, pointer),
		mediaKitTab({ from: screen.profile, to: screen.kit }, pointer),
		// Promoted straight from the panel, which is where the app puts the control.
		addToListDialog({ from: screen.kit, to: screen.listAdd }),
		myLists({ from: screen.listAdd, to: screen.lists }, pointer),
		listDetail({ from: screen.lists, to: screen.list }, pointer),
		compareMode({ from: screen.list, to: screen.compare }),
		leaveCompare({ from: screen.compare, to: screen.list }, pointer),
		// Export runs on the selection compare just used, and hands the story to
		// Share still standing on the list — so Share's `from` is the finished frame.
		exportFlow({ from: screen.list, dialog: screen.exportDialog, done: screen.exported }, pointer),
		shareModal({ from: screen.exported, to: screen.share }),
		restart({ from: screen.share, to: screen.analyze, reset: analyze?.reset }, pointer),
	];
	// Record where each beat lands before adding any card — cards are timed off
	// these marks, so inserting one first would move them.
	const beatStart: number[] = [];
	const beatEnd: number[] = [];
	for (const beat of beats) {
		beatStart.push(master.duration());
		if (beat) master.add(beat);
		beatEnd.push(master.duration());
	}

	/**
	 * A `StoryMark` in master time, or null if unresolvable (skipped beat, renamed
	 * label). Beat labels are timeline-relative, so they shift by the append time.
	 */
	const markTime = ({ beat, at, offset = 0 }: StoryMark) => {
		const i = beat - 1;
		if (beatStart[i] === undefined) return null;
		if (at === "start") return beatStart[i] + offset;
		if (at === "end") return beatEnd[i] + offset;
		const label = beats[i]?.labels[at];
		return label === undefined ? null : beatStart[i] + label + offset;
	};

	// Cards play *over* the story: `master.add` with an explicit time inserts rather
	// than appends, so a card fades up at its mark while the story runs underneath.
	// Queried from the mockup root, not `document` — a second mockup on the page
	// must not get wired into this timeline.
	for (const card of storyCards(shortlistFlow)) {
		const el = mockup.querySelector<HTMLElement>(`[data-wf-card="${card.step}"]`);
		const show = markTime(card.show);
		if (!el || show === null) continue;

		if (card.hide === undefined) {
			master.add(spotlight(el, card.dwell), show);
			continue;
		}
		const hide = markTime(card.hide);
		if (hide !== null) master.add(spotlight(el, holdForSpan(hide - show)), show);
	}

	// Hold until the mockup is actually on screen, then play once — unless the
	// visitor has already paused it, in which case autoplay must not override them.
	ScrollTrigger.create({
		trigger: mockup,
		start: "top 50%",
		once: true,
		onEnter: () => {
			if (!userPaused) master.play();
		},
	});

	// Pause/resume, revealed on hover. Wired here rather than in its own script
	// because `master` is local to this closure. The listener sits on the mockup so
	// a click anywhere on the canvas toggles; the button's own clicks bubble into
	// the same handler, so it stays a real control for keyboard users without
	// needing a second listener that would fire twice.
	if (toggle) {
		mockup.dataset.wfControls = "true";
		mockup.addEventListener("click", () => {
			// Once the story has finished, a click replays it rather than toggling a
			// timeline that has nowhere left to run.
			if (ended) {
				userPaused = false;
				toggle.removeAttribute("data-paused");
				toggle.setAttribute("aria-label", "Pause walkthrough");
				restartStory();
				return;
			}
			userPaused = !userPaused;
			toggle.toggleAttribute("data-paused", userPaused);
			toggle.setAttribute("aria-label", userPaused ? "Resume walkthrough" : "Pause walkthrough");
			if (userPaused) master.pause();
			else master.play();
		});
	}

	// Entering/leaving landscape is a mode change, so replay from the top rather
	// than resume the loop at a completely different size.
	//
	// The active layer must be set by hand: screen swaps are `tl.call()` callbacks,
	// which don't fire on a backwards seek. Beat 1 works in place and never claims
	// screen 1 — the restart beat normally hands it over — so without this the old
	// screen stays frozen until the story reaches its first swap. Inner state needs nothing;
	// each beat resets what it touches as the story arrives.
	function restartStory() {
		ended = false;
		toggle?.removeAttribute("data-ended");
		mockup.removeAttribute("data-wf-ended");
		for (const layer of Object.values(screen)) layer.removeAttribute("data-wf-active");
		screen.analyze.setAttribute("data-wf-active", "");
		master.restart();
		// restart() unpauses; a visitor who paused before rotating stays paused.
		if (userPaused) master.pause();
	}

	mockup.addEventListener(LANDSCAPE_OPEN, restartStory);
	mockup.addEventListener(LANDSCAPE_CLOSE, restartStory);
}

export function initWorkflowTimeline() {
	document.querySelectorAll<HTMLElement>("[data-workflow]").forEach((mockup) => {
		// Reduced motion only ever shows screen 3 (see initWorkflow), so that is the
		// one to stamp out; the rest of the story is never played.
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			stampScreens(mockup.querySelector('[data-wf-screen="3"]'));
			initWorkflow(mockup);
			return;
		}
		// Everything but screen 1 ships as a <template> (StoryStep `lazy`), and building
		// the fifteen-beat timeline measures every screen. Both used to land before the
		// first frame and held back FCP/LCP on phones, so they wait until it has painted,
		// and the screens go in one at a time so no single task is long.
		afterFirstPaint(() => {
			const pending = Array.from(mockup.querySelectorAll<HTMLTemplateElement>("template[data-wf-lazy]"));
			const next = () => {
				const template = pending.shift();
				if (!template) return initWorkflow(mockup);
				template.replaceWith(template.content);
				whenIdle(next);
			};
			next();
		});
	});
}

/** Replaces a screen's `<template>` with its markup. Idempotent: no template, nothing to do. */
function stampScreens(screen: Element | null) {
	const template = screen?.querySelector<HTMLTemplateElement>("template[data-wf-lazy]");
	template?.replaceWith(template.content);
}

function whenIdle(task: () => void) {
	if ("requestIdleCallback" in window) window.requestIdleCallback(task, { timeout: 1000 });
	else setTimeout(task, 50);
}

/** Runs `task` once the browser has painted and has a quiet moment — never before the first frame. */
function afterFirstPaint(task: () => void) {
	requestAnimationFrame(() => setTimeout(() => whenIdle(task), 0));
}

initWorkflowTimeline();
// Re-init after Astro view transitions / client-side swaps.
document.addEventListener("astro:page-load", initWorkflowTimeline);
