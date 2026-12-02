import { ChartUpwardIcon } from "@sanity/icons/ChartUpward";
import { definePlugin } from "sanity";
import { route } from "sanity/router";

import { RankingsTool } from "./RankingsTool";

/** The Rankings screen, as a tool in the Studio's top bar. */
export const rankingsTool = definePlugin({
	name: "influenze-rankings",
	tools: [
		{
			name: "rankings",
			title: "Rankings",
			icon: ChartUpwardIcon,
			component: RankingsTool,
			router: route.create("/", [route.create("/:page")]),
		},
	],
});
