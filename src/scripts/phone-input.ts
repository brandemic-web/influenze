/**
 * Country picker for the /demo phone field (intl-tel-input). The visitor types the
 * national number beside a flag and dial code; `fullNumber()` hands the server the
 * E.164 form (`+447700900123`), which lib/phone.ts and MSG91 both read. Without
 * this script the plain field still works: the server parses what was typed.
 */
import intlTelInput from "intl-tel-input";
import "intl-tel-input/styles";
import { PHONE_INPUT } from "../data/demo";

export interface PhoneInput {
	/** The number in E.164 when it can be built, else exactly what was typed. */
	fullNumber: () => string;
	/** False only when the number is known to be impossible for the chosen country. */
	looksValid: () => boolean;
}

export function initPhoneInput(input: HTMLInputElement): PhoneInput {
	// The no-JS placeholder shows "+91 …"; beside a separate dial code the widget's own example reads better.
	input.removeAttribute("placeholder");

	const iti = intlTelInput(input, {
		initialCountry: PHONE_INPUT.initialCountry,
		countryOrder: [...PHONE_INPUT.countryOrder],
		separateDialCode: true,
		countrySearch: true,
		placeholderNumberPolicy: intlTelInput.PLACEHOLDER_POLICY.AGGRESSIVE,
		containerClass: "w-full",
		// Validation and formatting rules (~260 KB) load after the page, only here.
		loadUtils: () => import("intl-tel-input/utils"),
	});

	return {
		fullNumber: () => {
			const number = iti.getNumber();
			if (number.startsWith("+")) return number;
			// Rules not loaded yet: build it by hand, dropping a trunk 0 (UK 07700… → +44 7700…).
			const dialCode = iti.getSelectedCountry()?.dialCode;
			const digits = input.value.replace(/\D/g, "").replace(/^0+/, "");
			return dialCode && digits && !input.value.trim().startsWith("+") ? `+${dialCode}${digits}` : input.value;
		},
		looksValid: () => iti.isValidNumber() !== false,
	};
}
