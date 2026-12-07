/**
 * Server actions. `demoRequest` backs the /demo form: it validates every field,
 * checks Turnstile, then saves the request to the Leads sheet through Apps Script.
 * Runs only in the Worker; its secrets are never sent to the browser.
 */
import { ActionError, defineAction } from "astro:actions";
import { z } from "astro/zod";
import { APPS_SCRIPT_URL, LEADS_SHARED_SECRET, TURNSTILE_SECRET_KEY } from "astro:env/server";
import { REPRESENT_OPTIONS, SPEND_OPTIONS, WORK_EMAIL_ERROR } from "../data/demo";
import { emailType, isWorkEmail } from "../lib/email-type";
import { appendToSheet } from "../lib/sheets";
import { verifyTurnstile } from "../lib/turnstile";

export const server = {
	demoRequest: defineAction({
		accept: "form",
		input: z.object({
			name: z
				.string({ error: "Enter your full name" })
				.trim()
				.min(2, "Enter your full name")
				.max(100, "Name is too long")
				.regex(/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u, "Use letters only in your name"),
			company: z.string({ error: "Enter your company name" }).trim().min(2, "Enter your company name").max(120, "Company name is too long"),
			email: z.string({ error: "Enter your work email" }).trim().toLowerCase().max(254, "Email is too long").pipe(z.email("Enter a valid work email"))
				.refine(isWorkEmail, WORK_EMAIL_ERROR),
			phone: z
				.string({ error: "Enter your phone number" })
				.trim()
				.max(20, "Phone number is too long")
				.regex(/^\+?[0-9][0-9 ()-]*[0-9]$/, "Enter a valid phone number")
				.refine((value) => {
					const digits = value.replace(/\D/g, "").length;
					return digits >= 7 && digits <= 15;
				}, "Enter a valid phone number"),
			spend: z.enum(SPEND_OPTIONS, { error: "Select your monthly influencer spend" }),
			represent: z.enum(REPRESENT_OPTIONS, { error: "Choose who you represent" }),
			source: z.string().max(500).nullish(),
			website: z.string().nullish(), // honeypot: people never see it, bots fill it
			"cf-turnstile-response": z.string().min(1, "Complete the verification check"),
		}),

		handler: async (input, context) => {
			// A filled honeypot is a bot. Report success so it learns nothing.
			if (input.website) return { ok: true };

			if (!APPS_SCRIPT_URL || !LEADS_SHARED_SECRET || !TURNSTILE_SECRET_KEY) {
				console.error("demoRequest: APPS_SCRIPT_URL, LEADS_SHARED_SECRET or TURNSTILE_SECRET_KEY is not set");
				throw new ActionError({
					code: "INTERNAL_SERVER_ERROR",
					message: "We couldn't send your request just now. Please try again in a minute.",
				});
			}

			const ip = context.request.headers.get("CF-Connecting-IP") ?? undefined;
			if (!(await verifyTurnstile(input["cf-turnstile-response"], TURNSTILE_SECRET_KEY, ip))) {
				throw new ActionError({ code: "FORBIDDEN", message: "Verification failed. Refresh the page and try again." });
			}

			// Awaited on purpose: the sheet is the only copy of the request.
			try {
				await appendToSheet(APPS_SCRIPT_URL, LEADS_SHARED_SECRET, {
					name: input.name,
					company: input.company,
					email: input.email,
					emailType: emailType(input.email),
					phone: input.phone,
					spend: input.spend,
					represent: input.represent,
					source: input.source ?? "",
					country: (context.request as Request & { cf?: { country?: string } }).cf?.country ?? "",
				});
			} catch (err) {
				console.error("Saving demo request to the sheet failed", err instanceof Error ? err.message : err);
				throw new ActionError({
					code: "INTERNAL_SERVER_ERROR",
					message: "We couldn't send your request just now. Please try again in a minute.",
				});
			}

			return { ok: true };
		},
	}),
};
