/**
 * Hands a validated request to the Google Apps Script web app, which appends it
 * to the Leads sheet. Only server code may import this: the URL and the shared
 * secret must never reach the browser.
 */
type ScriptResponse = { ok: true; duplicate: boolean; id: string } | { ok: false; error: string };

export async function appendToSheet(url: string, secret: string, data: Record<string, string>) {
	const res = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ secret, ...data }),
		redirect: "follow", // Apps Script answers through a 302 redirect
		signal: AbortSignal.timeout(15_000), // a cold start can be slow
	});

	const text = await res.text();
	let result: ScriptResponse;
	try {
		result = JSON.parse(text);
	} catch {
		// Usually a wrong deployment URL, or access not set to "Anyone".
		throw new Error(`Apps Script returned non-JSON (HTTP ${res.status}): ${text.slice(0, 120)}`);
	}

	if (!result.ok) throw new Error(`Apps Script rejected the request: ${result.error}`);
	return result;
}
