/**
 * Ask the site to rebuild: a repository_dispatch to its GitHub repo, the
 * same way the Sanity publish webhook does. deploy.yml answers to
 * "rankings-refresh". A failure is logged, not thrown: the snapshot is
 * already saved, and the next build picks it up.
 */

export const REBUILD_EVENT = "rankings-refresh";

export async function triggerRebuild(repo: string, token: string | undefined, fetcher: typeof fetch = fetch): Promise<boolean> {
	if (!token) {
		console.warn(`rankings rebuild: no GitHub token, skipping ${REBUILD_EVENT}`);
		return false;
	}
	try {
		const res = await fetcher(`https://api.github.com/repos/${repo}/dispatches`, {
			method: "POST",
			headers: {
				accept: "application/vnd.github+json",
				authorization: `Bearer ${token}`,
				"x-github-api-version": "2022-11-28",
				"user-agent": "influenze-rankings",
			},
			body: JSON.stringify({ event_type: REBUILD_EVENT }),
		});
		if (res.status !== 204) {
			console.error(`rankings rebuild: refused, HTTP ${res.status}`);
			return false;
		}
		return true;
	} catch (err) {
		console.error(`rankings rebuild: failed: ${err}`);
		return false;
	}
}
