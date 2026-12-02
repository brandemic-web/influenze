import { Box, Card, Container, Flex, Spinner, Stack, Text } from "@sanity/ui";
import { useRouter } from "sanity/router";

import { numbersFor, pathOfRoute, useRankingsData } from "./data";
import { PageList } from "./PageList";
import { PageView } from "./PageView";

/** The Rankings screen: every ranking page, and one page at a time. */
export function RankingsTool() {
	const router = useRouter();
	const { pages, everywhere, stats, snapshot, error, loading, client } = useRankingsData();
	const open = (router.state as { page?: string }).page;
	const page = open ? pages.find((p) => p.path === pathOfRoute(open)) : undefined;

	return (
		<Box padding={4} style={{ overflow: "auto", height: "100%" }}>
			<Container width={3}>
				<Stack gap={4}>
					{error && <Card padding={3} radius={2} tone="critical"><Text size={1}>Couldn't load everything: {error}</Text></Card>}
					{stats?.notes?.map((note) => <Card key={note} padding={3} radius={2} tone="caution"><Text size={1}>{note}</Text></Card>)}
					{loading ? (
						<Flex justify="center" padding={5}><Spinner /></Flex>
					) : page ? (
						<PageView
							client={client}
							page={page}
							entry={snapshot.get(page.path)}
							numbers={numbersFor(stats, page.path)}
							trafficDays={stats?.trafficDays}
							everywhere={everywhere}
							onBack={() => router.navigate({})}
						/>
					) : (
						<PageList pages={pages} snapshot={snapshot} stats={stats} onOpen={(key) => router.navigate({ page: key })} />
					)}
				</Stack>
			</Container>
		</Box>
	);
}
