import { useSwarmTabState } from "@domains/swarm/swarm-hooks";
import { lazy } from "react";
import { useTranslation } from "react-i18next";
=======
import { swarmBusyWorkerCount } from "../../agent-swarm/swarm-view-model-mapping";
import { useSwarmActivity } from "../hooks/useSwarmActivity";
>>>>>>> d0ec73c5c1 (feat(swarm): 对齐蜂巢运行时、交互与工具)
import { useActivityRuntimeIds } from "../registry/context";
import type { ActivityTabDefinition } from "../registry/types";

const SwarmTabPanel = lazy(() =>
	import("@domains/swarm/components/SwarmTabPanel").then((module) => ({ default: module.SwarmTabPanel })),
);

/** Appears once a session in this workspace has run a swarm, and stays after it ends so it can be reviewed. */
export const swarmTabDefinition: ActivityTabDefinition = {
	id: "swarm",
	order: 35,
	removable: true,
	source: "builtin",
	useMeta: () => {
<<<<<<< HEAD
		const { t } = useTranslation("swarm");
		const swarm = useSwarmTabState(useActivityRuntimeIds());
		if (!swarm) return null;
		return {
			label: t("tab"),
			icon: "icon-[mdi--beehive-outline]",
			badge: swarm.busy || undefined,
		};
	},
	component: SwarmTabPanel,
};
