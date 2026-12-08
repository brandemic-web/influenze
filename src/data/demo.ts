import type { WorkflowIconName } from "./workflowIcons";

export const DEMO_PATH = "/demo/";
export const DEMO_LABEL = "Request a demo";
/** Where Request a demo buttons go: an outside booking page when `PUBLIC_DEMO_URL` is set. */
export const DEMO_HREF = import.meta.env.PUBLIC_DEMO_URL?.trim() || DEMO_PATH;

/**
 * The only values the server accepts for the two choice fields. The form renders
 * from these lists and the `demoRequest` action validates against them, so the two
 * cannot drift. The Apps Script (SPEND_OPTIONS / REPRESENT_OPTIONS in Code.gs)
 * checks the same lists again: change one here and it must change there too.
 */
export const SPEND_OPTIONS = [
	"Not started yet",
	"Under $5k",
	"$5k–$25k",
	"$25k–$50k",
	"$50k–$100k",
	"Over $100k",
] as const;
export const REPRESENT_OPTIONS = ["Agency", "Brand", "Creators"] as const;

/** The phone field's country picker: India first, then the markets we sell to most. */
export const PHONE_INPUT = {
	initialCountry: "in",
	countryOrder: ["in", "us", "gb", "ae", "sg", "au"],
} as const;

/** Shown by the server and on blur when the email is a personal or throwaway address. */
export const WORK_EMAIL_ERROR = "Please use your work email";

export const DEMO_PAGE = {
	title: "Request a personalised demo | Influenze.ai",
	description: "Request a 30-minute walkthrough of Influenze.ai for your brand, agency or creator roster.",
	heading: "Find creators who *fit your campaign.*",
	intro: "Go from a campaign brief to a shareable shortlist. Search 450M+ creator profiles across Instagram, YouTube and TikTok, then vet your picks before you reach out.",
	benefits: [
		"Find creators by niche, location and audience",
		"Check follower quality and estimated rates per post",
		"Compare creators and share view-only shortlists",
		"Unlock contact details and export lists for outreach",
	],
	form: {
		heading: "Get a 30‑minute *personalised demo*",
		fields: [
			{ name: "name", label: "Name", autocomplete: "name", type: "text", maxlength: 100 },
			{ name: "company", label: "Company name", autocomplete: "organization", type: "text", maxlength: 120 },
			{ name: "email", label: "Work email", autocomplete: "email", type: "email", maxlength: 254 },
			// Outside India the number needs its country code; the placeholder shows the shape
			// (scripts/phone-input.ts drops it once the country picker supplies the code).
			{ name: "phone", label: "Phone number", autocomplete: "tel", type: "tel", maxlength: 20, placeholder: "+91 98765 43210" },
		] as const,
		roleLabel: "Who do you represent?",
		roles: [
			{ label: "Agency", icon: "usersRound" },
			{ label: "Brand", icon: "badge" },
			{ label: "Creators", icon: "parameterMagic" },
		] satisfies { label: (typeof REPRESENT_OPTIONS)[number]; icon: WorkflowIconName }[],
		budget: {
			label: "Monthly influencer spend",
			placeholder: "Select an option",
			options: SPEND_OPTIONS,
		},
		submitLabel: DEMO_LABEL,
		privacyLead: "See how we handle your details in our",
		privacyLabel: "Privacy Policy",
		success: {
			heading: "Thanks, your demo request is in.",
			message: "We’ll email you within one business day to book a time.",
			claimLabel: "Claim free credits",
			homeLabel: "Back to home",
			spamNote: "Didn’t get our email? Check your spam folder.",
		},
	},
};
