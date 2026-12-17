import type { ModelCallContributionContext, RuntimeToolDefinition } from "@centfox/runtime-core/kernel";
import { SessionExtensionComposition } from "@centfox/runtime-core/session-extensions";
import { afterEach, describe, expect, it } from "vitest";
import {
	CODING_AGENT_GOAL_CREATE,
	CODING_AGENT_GOAL_STATE_READ,
	createCodingAgentGoalSessionExtension,
} from "../../../src/features/goal/index.js";
import { createToolActivationLedger } from "../../../src/features/tool-disclosure/activation-ledger.js";
import { resolveToolDisclosure } from "../../../src/tool-policy/tool-disclosure.js";

const signal = new AbortController().signal;

describe("goal tools stay loaded while a goal is active", () => {
	const disposals: Array<() => Promise<void> | void> = [];

	afterEach(async () => {
		for (const dispose of disposals.splice(0).reverse()) await dispose();
	});

	async function createSession() {
		let id = 0;
		const ledger = createToolActivationLedger();
		const composition = await SessionExtensionComposition.create({
			createId: () => `id-${++id}`,
			definitions: [
				createCodingAgentGoalSessionExtension({
					activation: { mode: "scope", scope: "conversation" },
					scenario: "conversation",
					loadTools: (toolNames) => {
						for (const toolName of toolNames) ledger.activate(toolName);
					},
				}),
			],
		});
		disposals.push(() => composition.dispose());
		const prepared = await composition.features[0]?.prepare({ signal });
		if (!prepared) throw new Error("Expected goal feature");
		disposals.push(() => prepared.dispose());
		const goalProvider = (await prepared.contribute({ signal })).modelCallProviders?.[0];
		if (!goalProvider) throw new Error("Expected goal model-call provider");
		const provider = goalProvider;

		/** One model call: the goal contributes, then disclosure partitions the eligible tools. */
		async function modelCall() {
			const contribution = await provider.contribute({ signal } as ModelCallContributionContext);
			const eligible = new Map<string, RuntimeToolDefinition>([
				["read", readTool],
				// Goal registrations get disclosureOrigin "builtin" in the real composition.
				...(contribution.tools ?? []).map(
					(tool) => [tool.name, { ...tool, disclosureOrigin: "builtin" as const }] as const,
				),
			]);
			const { listed, deferred } = resolveToolDisclosure({
				tools: eligible,
				activated: new Set(ledger.read()),
			});
			return { listed: [...listed.keys()], tools: listed, deferred };
		}

		return { composition, ledger, modelCall };
	}

	it("loads get_goal and update_goal once when the model starts a goal, so finishing it needs no tool_search", async () => {
		const session = await createSession();
		const idle = await session.modelCall();
		expect(idle.listed).toEqual(["read"]);

		// The user asks for a goal; the model loads create_goal and calls it.
		session.ledger.activate("create_goal");
		const beforeGoal = await session.modelCall();
		expect(beforeGoal.listed).toEqual(["read", "create_goal"]);
		await beforeGoal.tools.get("create_goal")?.execute({
			sessionId: "s",
			turnId: "t",
			toolCallId: "create",
			input: { objective: "Ship a verified change" },
			signal,
		});

		// The next request appends the goal tools once, after everything sent before.
		const working = await session.modelCall();
		expect(working.listed).toEqual(["read", "get_goal", "create_goal", "update_goal"]);

		const goal = session.composition.invokeSync(CODING_AGENT_GOAL_STATE_READ, undefined);
		if (!goal) throw new Error("Expected an active goal");
		await working.tools.get("update_goal")?.execute({
			sessionId: "s",
			turnId: "t",
			toolCallId: "update",
			input: { goal_id: goal.goalId, status: "complete" },
			signal,
		});

		// The closing request after update_goal keeps the exact tool array of the goal's requests.
		const closing = await session.modelCall();
		expect(session.composition.invokeSync(CODING_AGENT_GOAL_STATE_READ, undefined)?.status).toBe("complete");
		expect(closing.listed).toEqual(working.listed);
		expect(session.ledger.read()).toEqual(["create_goal", "get_goal", "update_goal"]);
	});

	it("has the goal tools in the first request of a goal started from the app", async () => {
		const session = await createSession();
		session.composition.invokeSync(CODING_AGENT_GOAL_CREATE, { objective: "Started from the goal button" });

		const first = await session.modelCall();
		const second = await session.modelCall();

		expect(first.listed).toEqual(["read", "get_goal", "update_goal"]);
		expect([...first.deferred.keys()]).toEqual(["create_goal"]);
		expect(second.listed).toEqual(first.listed);
	});
});

const readTool: RuntimeToolDefinition = {
	name: "read",
	label: "read",
	description: "Read a file.",
	inputSchema: { type: "object", properties: {} },
	modelOrder: 100,
	async execute() {
		return { content: [] };
	},
};
