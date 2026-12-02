/**
 * The Rankings service. For now it only serves the page list the site build
 * reads; refresh and refill are ported here next (see README.md).
 */

const SNAPSHOT_OBJECT = "snapshot.json";

export default {
	async fetch(request, env): Promise<Response> {
		const url = new URL(request.url);
		if (request.method !== "GET") return new Response("method not allowed", { status: 405 });

		if (url.pathname === "/health") {
			const snapshot = await env.RANKINGS.head(SNAPSHOT_OBJECT);
			return Response.json({
				ok: true,
				snapshot: snapshot ? { size: snapshot.size, uploaded: snapshot.uploaded } : null,
				key_set: Boolean(env.RANKINGS_API_KEY),
			});
		}

		if (url.pathname === "/snapshot.json") {
			const snapshot = await env.RANKINGS.get(SNAPSHOT_OBJECT);
			if (!snapshot) return new Response("no snapshot yet", { status: 404 });
			return new Response(snapshot.body, {
				headers: {
					"content-type": "application/json",
					"cache-control": "public, max-age=300",
					// Public data; the Studio's Rankings screen reads it from the browser.
					"access-control-allow-origin": "*",
				},
			});
		}

		return new Response("not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;
