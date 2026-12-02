/**
 * Submits the /demo form to the `demoRequest` server action and shows its
 * field errors, status line and thank-you state. Everything that matters is
 * validated again on the server; this only makes the feedback immediate.
 */
import { actions, isInputError } from "astro:actions";
import { PARAMS, savedTouch, sendEvent } from "./analytics";

interface TurnstileApi {
	reset: (widget?: string | HTMLElement) => void;
}
const turnstile = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

/**
 * The page and tags the request came from, for the sheet. A visitor who landed
 * from an ad on another page keeps that ad's saved tags, and `from` names the
 * page whose button led here.
 */
function requestSource(): string {
	const query = new URLSearchParams(location.search);
	const touch = savedTouch();
	for (const key of PARAMS) {
		const value = touch[key];
		if (typeof value === "string" && !query.has(key)) query.set(key, value);
	}
	try {
		const ref = new URL(document.referrer);
		if (ref.origin === location.origin && ref.pathname !== location.pathname) query.set("from", ref.pathname);
	} catch {
		// No referrer, or not a URL.
	}
	const search = query.toString();
	return (location.pathname + (search ? `?${search}` : "")).slice(0, 500);
}

function initDemoForm() {
	const form = document.querySelector<HTMLFormElement>("[data-demo-form]");
	if (!form || form.dataset.ready) return;
	form.dataset.ready = "true";

	const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
	const status = form.querySelector<HTMLElement>("[data-status]")!;
	const widget = form.querySelector<HTMLElement>(".cf-turnstile");
	const source = form.querySelector<HTMLInputElement>('input[name="source"]')!;
	const label = button.textContent;

	const showStatus = (text: string, isError: boolean) => {
		status.textContent = text;
		status.classList.toggle("text-red-300", isError);
		status.classList.toggle("text-white/80", !isError);
	};

	const clearErrors = () => {
		form.querySelectorAll<HTMLElement>("[data-error-for]").forEach((el) => (el.textContent = ""));
		form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
		showStatus("", false);
	};

	const setSending = (sending: boolean) => {
		button.disabled = sending;
		button.textContent = sending ? "Sending…" : label;
	};

	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		clearErrors();

		source.value = requestSource();

		setSending(true);
		showStatus("Sending…", false);

		let error;
		try {
			({ error } = await actions.demoRequest(new FormData(form)));
		} catch {
			setSending(false);
			showStatus("We couldn't reach the server. Check your connection and try again.", true);
			return;
		}
		setSending(false);

		if (!error) {
			// The demo conversion. Choices only: no name, email or phone goes to analytics.
			const data = new FormData(form);
			sendEvent("generate_lead", {
				form_name: "demo_request",
				represent: String(data.get("represent") ?? ""),
				monthly_spend: String(data.get("spend") ?? ""),
				page_path: location.pathname,
			});
			const title = document.createElement("h2");
			title.className = "text-[clamp(1.5rem,8vw,2rem)] leading-[1.13] tracking-tight sm:text-3xl lg:text-4xl";
			title.tabIndex = -1;
			title.textContent = form.dataset.successHeading ?? "Thanks, your demo request is in.";
			const note = document.createElement("p");
			note.className = "mt-4 text-[0.875rem] leading-relaxed text-white/80";
			note.textContent = form.dataset.successMessage ?? "";
			form.replaceChildren(title, note);
			title.focus();
			return;
		}

		if (isInputError(error)) {
			// Rejected before the Turnstile token was spent, so it stays valid.
			let firstInvalid: HTMLElement | null = null;
			for (const [field, messages] of Object.entries(error.fields)) {
				const slot = form.querySelector<HTMLElement>(`[data-error-for="${CSS.escape(field)}"]`);
				const inputs = form.querySelectorAll<HTMLElement>(`[name="${CSS.escape(field)}"]`);
				if (!slot || !messages?.length) continue;
				slot.textContent = messages[0];
				inputs.forEach((el) => el.setAttribute("aria-invalid", "true"));
				firstInvalid ??= inputs[0] ?? null;
			}
			if (error.fields["cf-turnstile-response"]) showStatus("Complete the verification check, then send again.", true);
			firstInvalid?.focus();
			return;
		}

		// The token was spent (or the server failed): ask Turnstile for a fresh one.
		turnstile()?.reset(widget ?? undefined);
		showStatus(error.message || "Something went wrong. Please try again in a minute.", true);
	});
}

initDemoForm();
document.addEventListener("astro:page-load", initDemoForm);
