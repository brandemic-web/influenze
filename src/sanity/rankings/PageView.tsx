import { Avatar, Badge, Box, Button, Card, Checkbox, Flex, Grid, Heading, Radio, Select, Stack, Text, TextInput } from "@sanity/ui";
import { useToast } from "@sanity/ui/toast";
import { useMemo, useState } from "react";
import type { SanityClient } from "sanity";
import { IntentLink } from "sanity/router";

import { pinCreator, removeCreators, restoreRemoval, setReviewed, unpinCreator } from "./actions";
import {
	REMOVAL_REASONS, REVIEW_LABELS, formatDate, formatNumber, handleOf, newHandles, reviewState, waitingForService,
	type Creator, type PageDoc, type PageNumbers, type Removal, type SnapshotPage,
} from "./data";
import { REVIEW_TONES } from "./PageList";

interface Props {
	client: SanityClient;
	page: PageDoc;
	entry?: SnapshotPage;
	numbers?: PageNumbers;
	trafficDays?: number;
	everywhere: Removal[];
	onBack: () => void;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
	return (
		<Card padding={3} radius={2} tone="transparent" border>
			<Stack gap={2}>
				<Text size={1} muted>{label}</Text>
				<Text size={3} weight="semibold">{value}</Text>
				{note && <Text size={1} muted>{note}</Text>}
			</Stack>
		</Card>
	);
}

/** One page: its numbers, its creators with remove and pin, review, and what's been removed. */
export function PageView({ client, page, entry, numbers, trafficDays = 28, everywhere, onBack }: Props) {
	const toast = useToast();
	const [ticked, setTicked] = useState<Set<string>>(new Set());
	const [reason, setReason] = useState("");
	const [scope, setScope] = useState<"page" | "everywhere">("page");
	const [pinHandle, setPinHandle] = useState("");
	const [pinPosition, setPinPosition] = useState(1);
	const [busy, setBusy] = useState(false);

	const plat = page.recipe?.plat ?? "IG";
	const perPage = page.recipe?.creatorsPerPage ?? 10;
	const fresh = useMemo(() => new Set(newHandles(page, entry)), [page, entry]);
	const [state, freshCount] = reviewState(page, entry);
	const removedEverywhere = everywhere.filter((r) => (r.plat ?? plat) === plat);

	async function run(label: string, action: () => Promise<unknown>, done: string) {
		setBusy(true);
		try {
			await action();
			toast.push({ status: "success", title: done });
		} catch (err) {
			toast.push({ status: "error", title: `${label} failed`, description: err instanceof Error ? err.message : String(err) });
		} finally {
			setBusy(false);
		}
	}

	const toggle = (handle: string, on: boolean) => {
		const next = new Set(ticked);
		on ? next.add(handle) : next.delete(handle);
		setTicked(next);
	};

	const remove = () =>
		run(
			"Removing",
			async () => {
				await removeCreators(client, page, [...ticked], reason, scope);
				setTicked(new Set());
			},
			`${ticked.size} removed. The page fills the gap in a minute: from the bench first, then a search (about Rs 1.5 a creator).`,
		);

	const creatorRow = (c: Creator, onPage: boolean) => {
		const handle = handleOf(c);
		return (
			<Card key={handle} padding={2} radius={2} tone={ticked.has(handle) ? "critical" : "default"} border>
				<Flex gap={3} align="center">
					{onPage && <Checkbox checked={ticked.has(handle)} onChange={(e) => toggle(handle, e.currentTarget.checked)} disabled={busy} />}
					<Box style={{ width: 28 }}><Text size={1} muted>{c.rank ?? "–"}</Text></Box>
					<Avatar src={c.photo_url ?? undefined} size={1} />
					<Stack gap={2} flex={1}>
						<Text weight="semibold">{c.name ?? handle}</Text>
						<Text size={1} muted>
							<a href={c.url ?? undefined} target="_blank" rel="noreferrer">@{handle}</a>
							{` · ${c.tier ?? ""}`}
						</Text>
					</Stack>
					<Box style={{ width: 90 }}><Text size={1}>{formatNumber(c.followers)}</Text></Box>
					<Box style={{ width: 70 }}><Text size={1}>{c.engagement_rate != null ? `${c.engagement_rate}%` : "–"}</Text></Box>
					{c.audience_interest != null && <Box style={{ width: 70 }}><Text size={1}>{c.audience_interest}% fit</Text></Box>}
					{c.pinned && (
						<Flex gap={2} align="center">
							<Badge tone="primary">Pinned at {c.pin_position}</Badge>
							<Button mode="bleed" tone="critical" text="Unpin" fontSize={1} padding={2} disabled={busy}
								onClick={() => run("Unpinning", () => unpinCreator(client, page, handle), `@${handle} unpinned. The page updates in a minute.`)} />
						</Flex>
					)}
					{/* New only means something once the page has been reviewed. */}
					{onPage && state !== "not_reviewed" && fresh.has(handle) && <Badge tone="caution">New</Badge>}
				</Flex>
			</Card>
		);
	};

	const removedRow = (r: Removal, isEverywhere: boolean) => (
		<Flex key={r._key} gap={3} align="center">
			<Text size={1} style={{ flex: 1 }}>
				@{r.handle} · {REMOVAL_REASONS[r.reason ?? ""] ?? r.reason ?? ""} · {formatDate(r.addedAt)}
			</Text>
			<Button mode="ghost" text="Restore" fontSize={1} padding={2} disabled={busy}
				onClick={() => run("Restoring", () => restoreRemoval(client, page, r._key, isEverywhere), `@${r.handle} can come back at the next refresh.`)} />
		</Flex>
	);

	const t = numbers?.traffic;
	return (
		<Stack gap={5}>
			<Stack gap={3}>
				<Box><Button mode="bleed" text="← Rankings" onClick={onBack} padding={2} /></Box>
				<Heading size={3}>{page.heading ?? page.path}</Heading>
				<Flex gap={3} align="center" wrap="wrap">
					<Text size={1} muted>{page.path}</Text>
					{entry?.url && <Text size={1}><a href={entry.url} target="_blank" rel="noreferrer">Open the page ↗</a></Text>}
					<Button as={IntentLink} intent="edit" params={{ id: page._id, type: "rankingPage" }} mode="ghost" text="Edit page settings" fontSize={1} padding={2} />
				</Flex>
				{waitingForService(page) ? (
					<Card padding={3} radius={2} tone="primary"><Text size={1}>Updating the page. The Rankings service usually takes under a minute.</Text></Card>
				) : page.lastSync?.at ? (
					<Card padding={3} radius={2} tone={page.lastSync.error ? "critical" : "positive"}>
						<Text size={1}>{page.lastSync.error ?? page.lastSync.message} ({formatDate(page.lastSync.at)})</Text>
					</Card>
				) : null}
			</Stack>

			<Grid gridTemplateColumns={[1, 2, 4]} gap={3}>
				<Stat label="Spent on searches" value={`Rs ${formatNumber(numbers?.spend?.cost_rs ?? 0)}`} note={`${formatNumber(numbers?.spend?.searches ?? 0)} searches`} />
				<Stat label="Sign-ups" value={formatNumber(numbers?.signups?.signups ?? 0)} note={`${formatNumber(numbers?.signups?.recent ?? 0)} in the last 30 days`} />
				<Stat label={`Google, last ${trafficDays} days`} value={`${formatNumber(t?.clicks ?? 0)} clicks`}
					note={`${formatNumber(t?.impressions ?? 0)} views in results${t?.position ? ` · position ${t.position}` : ""}`} />
				<Stat label={`Visits, last ${trafficDays} days`} value={formatNumber(t?.views ?? 0)} note={`${formatNumber(t?.signup_clicks ?? 0)} sign-up clicks`} />
			</Grid>
			{t?.top_queries?.length ? (
				<Stack gap={2}>
					<Text size={1} weight="semibold">Top Google searches</Text>
					{t.top_queries.map((q) => <Text key={q.query} size={1}>{q.query} · {q.clicks} clicks · {q.impressions} views</Text>)}
				</Stack>
			) : null}

			<Card padding={3} radius={2} border>
				<Flex gap={3} align="center" wrap="wrap">
					<Badge tone={REVIEW_TONES[state]}>{REVIEW_LABELS[state]}</Badge>
					<Text size={1} style={{ flex: 1 }}>
						{state === "needs_review" ? `${freshCount} new since the last review, marked New below.` : page.reviewedAt ? `Last reviewed ${formatDate(page.reviewedAt)}.` : "Check the creators, then mark the page reviewed."}
					</Text>
					{state !== "reviewed" && <Button tone="positive" text="Mark reviewed" disabled={busy || !entry?.creators?.length}
						onClick={() => run("Marking reviewed", () => setReviewed(client, page, entry, true), "Marked reviewed.")} />}
					{state === "reviewed" && <Button mode="ghost" text="Needs review again" disabled={busy}
						onClick={() => run("Updating review", () => setReviewed(client, page, entry, false), "Back to needs review.")} />}
				</Flex>
			</Card>

			<Stack gap={3}>
				<Heading size={1}>On the page now</Heading>
				{entry ? (
					<Text size={1} muted>
						{entry.creators?.length ?? 0} of {entry.stats?.wanted ?? perPage}
						{entry.passed ? "" : ` · short: ${entry.fail_reason}, so the page is kept out of Google`}
						{entry.refreshed_at ? ` · refreshed ${formatDate(entry.refreshed_at)}` : ""}. Tick the creators that don't belong.
					</Text>
				) : (
					<Text size={1} muted>Not refreshed yet.</Text>
				)}
				<Stack gap={2}>{(entry?.creators ?? []).map((c) => creatorRow(c, true))}</Stack>
				<Card padding={3} radius={2} tone="transparent" border>
					<Flex gap={3} align="center" wrap="wrap">
						<Box style={{ width: 240 }}>
							<Select value={reason} onChange={(e) => setReason(e.currentTarget.value)}>
								<option value="">Why?</option>
								{Object.entries(REMOVAL_REASONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
							</Select>
						</Box>
						<Flex gap={2} align="center"><Radio checked={scope === "page"} onChange={() => setScope("page")} /><Text size={1}>From this page</Text></Flex>
						<Flex gap={2} align="center"><Radio checked={scope === "everywhere"} onChange={() => setScope("everywhere")} /><Text size={1}>From every page</Text></Flex>
						<Button tone="critical" text={`Remove selected (${ticked.size})`} disabled={busy || !ticked.size || !reason} onClick={remove} />
					</Flex>
				</Card>
			</Stack>

			<Stack gap={3}>
				<Heading size={1}>Pin a creator</Heading>
				<Text size={1} muted>A pinned creator stays at their spot at every refresh. Someone not on the page is looked up first (about Rs 1.5).</Text>
				<Flex gap={3} wrap="wrap">
					<Box flex={1} style={{ minWidth: 220 }}>
						<TextInput placeholder="Handle or profile link" value={pinHandle} onChange={(e) => setPinHandle(e.currentTarget.value)} />
					</Box>
					<Box style={{ width: 150 }}>
						<Select value={pinPosition} onChange={(e) => setPinPosition(Number(e.currentTarget.value))}>
							{Array.from({ length: perPage }, (_, i) => <option key={i} value={i + 1}>Position {i + 1}</option>)}
						</Select>
					</Box>
					<Button text="Pin" disabled={busy || !pinHandle.trim()}
						onClick={() => run("Pinning", async () => { const h = await pinCreator(client, page, pinHandle, pinPosition); setPinHandle(""); return h; }, "Pinned. The page updates in a minute.")} />
				</Flex>
			</Stack>

			{entry?.bench?.length ? (
				<Stack gap={2}>
					<Heading size={1}>Waiting (bench)</Heading>
					<Text size={1} muted>These fill a gap first, before any new search.</Text>
					{entry.bench.map((c) => creatorRow(c, false))}
				</Stack>
			) : null}

			<Stack gap={3}>
				<Heading size={1}>Removed from this page</Heading>
				{(page.removed ?? []).length ? page.removed!.map((r) => removedRow(r, false)) : <Text size={1} muted>No one.</Text>}
			</Stack>
			<Stack gap={3}>
				<Heading size={1}>Removed from every {plat === "IG" ? "Instagram" : "YouTube"} page</Heading>
				{removedEverywhere.length ? removedEverywhere.map((r) => removedRow(r, true)) : <Text size={1} muted>No one.</Text>}
			</Stack>
		</Stack>
	);
}
