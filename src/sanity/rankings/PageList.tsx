import { Badge, Box, Card, Flex, Select, Stack, Text, TextInput } from "@sanity/ui";
import { useMemo, useState } from "react";

import {
	REVIEW_LABELS, formatDate, formatNumber, numbersFor, reviewState, routeKey, waitingForService,
	type PageDoc, type ReviewState, type SnapshotPage, type Stats,
} from "./data";

const STATUS_LABELS = { active: "Live", out_of_google: "Out of Google", hold: "On hold" } as const;
export const REVIEW_TONES: Record<ReviewState, "positive" | "caution" | "default"> = { reviewed: "positive", needs_review: "caution", not_reviewed: "default" };

interface Props {
	pages: PageDoc[];
	snapshot: Map<string, SnapshotPage>;
	stats: Stats | null;
	onOpen: (key: string) => void;
}

/** Every ranking page with its creators, review state, sign-ups and spend. */
export function PageList({ pages, snapshot, stats, onOpen }: Props) {
	const [review, setReview] = useState<"" | ReviewState>("");
	const [search, setSearch] = useState("");

	const rows = useMemo(
		() =>
			pages
				.map((page) => {
					const entry = snapshot.get(page.path);
					const [state, fresh] = reviewState(page, entry);
					return { page, entry, state, fresh, numbers: numbersFor(stats, page.path) };
				})
				.filter((r) => !review || r.state === review)
				.filter((r) => !search || `${r.page.path} ${r.page.heading ?? ""}`.toLowerCase().includes(search.toLowerCase())),
		[pages, snapshot, stats, review, search],
	);

	return (
		<Stack gap={4}>
			<Flex gap={3} wrap="wrap">
				<Box flex={1} style={{ minWidth: 220 }}>
					<TextInput placeholder="Find a page" value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
				</Box>
				<Box style={{ width: 220 }}>
					<Select value={review} onChange={(e) => setReview(e.currentTarget.value as "" | ReviewState)}>
						<option value="">Every review state</option>
						{(Object.keys(REVIEW_LABELS) as ReviewState[]).map((s) => (
							<option key={s} value={s}>{REVIEW_LABELS[s]}</option>
						))}
					</Select>
				</Box>
			</Flex>
			<Text size={1} muted>
				{rows.length} of {pages.length} pages
				{stats?.updatedAt ? ` · numbers from ${formatDate(stats.updatedAt)}` : ""}
			</Text>
			<Stack gap={2}>
				{rows.map(({ page, entry, state, fresh, numbers }) => {
					const kept = entry?.creators?.length ?? 0;
					const wanted = entry?.stats?.wanted ?? page.recipe?.creatorsPerPage ?? 10;
					return (
						<Card key={page._id} padding={3} radius={2} border as="button" onClick={() => onOpen(routeKey(page.path))} style={{ textAlign: "left", cursor: "pointer" }}>
							<Flex gap={3} align="center" wrap="wrap">
								<Stack gap={2} flex={1} style={{ minWidth: 260 }}>
									<Text weight="semibold">{page.heading ?? page.path}</Text>
									<Text size={1} muted>{page.path}</Text>
								</Stack>
								<Badge tone={page.status === "hold" ? "critical" : page.status === "out_of_google" ? "caution" : "positive"}>
									{STATUS_LABELS[page.status ?? "active"]}
								</Badge>
								<Badge tone={entry ? (entry.passed ? "positive" : "critical") : "default"}>
									{entry ? `${kept} of ${wanted}` : "Not refreshed"}
								</Badge>
								<Badge tone={REVIEW_TONES[state]}>{REVIEW_LABELS[state]}{fresh && state !== "not_reviewed" ? ` · ${fresh} new` : ""}</Badge>
								{waitingForService(page) && <Badge tone="primary">Updating</Badge>}
								<Box style={{ width: 110 }}>
									<Text size={1}>{formatNumber(numbers?.signups?.signups ?? 0)} sign-ups</Text>
								</Box>
								<Box style={{ width: 90 }}>
									<Text size={1}>Rs {formatNumber(numbers?.spend?.cost_rs ?? 0)}</Text>
								</Box>
							</Flex>
						</Card>
					);
				})}
			</Stack>
		</Stack>
	);
}
