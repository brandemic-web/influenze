/** The snapshot, its dated copies and the run history, in the private R2 bucket. */

import { SNAPSHOT_OBJECT, type Store } from "./refresh.ts";
import type { Snapshot } from "./types.ts";

const JSON_TYPE = { httpMetadata: { contentType: "application/json" } };

export function r2Store(bucket: R2Bucket): Store {
	return {
		async getSnapshot() {
			const obj = await bucket.get(SNAPSHOT_OBJECT);
			return obj ? ((await obj.json()) as Snapshot) : null;
		},
		async putSnapshot(snapshot, datedKey) {
			const text = JSON.stringify(snapshot, null, 2);
			// The dated copy first, so the live file never points at a run with no copy.
			await bucket.put(datedKey, text, JSON_TYPE);
			await bucket.put(SNAPSHOT_OBJECT, text, JSON_TYPE);
		},
		async putRun(key, run) {
			await bucket.put(key, JSON.stringify(run, null, 2), JSON_TYPE);
		},
	};
}
