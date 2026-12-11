import type { APIRoute } from "astro";

export const prerender = false;

// Meta (Facebook) Business domain verification, HTML-file method. Served from the
// Worker rather than public/: Workers Assets 307-redirects any static `/x.html` to
// `/x`, and Meta's checker needs the code at this exact URL with a 200.
export const GET: APIRoute = () =>
	new Response("0c1iktlwdr215waaw7lafu7j5g5xjp", {
		headers: { "Content-Type": "text/html; charset=utf-8" },
	});
