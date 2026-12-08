/**
 * Submits the /demo form to the `demoRequest` server action and shows its
 * field errors, status line and thank-you state. Everything that matters is
 * validated again on the server; this only makes the feedback immediate.
 */
import { actions, isInputError } from "astro:actions";
import { WORK_EMAIL_ERROR } from "../data/demo";
import { isWorkEmail } from "../lib/email-type";
import { PARAMS, savedTouch, sendEvent } from "./analytics";
import { initPhoneInput } from "./phone-input";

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
	const phoneField = form.querySelector<HTMLInputElement>('input[name="phone"]');
	const phoneInput = phoneField ? initPhoneInput(phoneField) : null;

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

	// Flag a personal address while it's typed, picked from autofill, or left; the server rejects it anyway.
	const email = form.querySelector<HTMLInputElement>('input[name="email"]');
	const emailError = form.querySelector<HTMLElement>('[data-error-for="email"]');
	/** True, with the error shown, when the field holds a personal address. */
	const flagPersonalEmail = (): boolean => {
		if (!email) return false;
		const value = email.value.trim();
		const personal = /@[^@\s]+\.[a-z]{2,}$/i.test(value) && !isWorkEmail(value);
		if (personal) {
			if (emailError) emailError.textContent = WORK_EMAIL_ERROR;
			email.setAttribute("aria-invalid", "true");
		} else if (emailError?.textContent === WORK_EMAIL_ERROR) {
			emailError.textContent = "";
			email.removeAttribute("aria-invalid");
		}
		return personal;
	};
	for (const type of ["input", "change", "blur"]) email?.addEventListener(type, flagPersonalEmail);

	form.addEventListener("submit", async (event) => {
		event.preventDefault();
		clearErrors();
		if (flagPersonalEmail()) {
			email?.focus();
			return;
		}

		source.value = requestSource();

		setSending(true);
		showStatus("Sending…", false);

		let error;
		try {
			const data = new FormData(form);
			// Send the full international number (+44 7700…), not just what was typed beside the flag.
			if (phoneInput) data.set("phone", phoneInput.fullNumber());
			({ error } = await actions.demoRequest(data));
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
			// Swap the form for the thank-you panel that is already in the markup.
			const panel = form.querySelector<HTMLElement>("[data-success-panel]");
			form.querySelectorAll<HTMLElement>(":scope > :not([data-success-panel])").forEach((el) => (el.hidden = true));
			form.dataset.done = "";
			if (panel) {
				panel.hidden = false;
				panel.querySelector<HTMLElement>("[data-success-title]")?.focus();
			}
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
