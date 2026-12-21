import type { AgentProfile, TeamDefinition } from "@centfox/agent-team";
import { pluginBlueprintId } from "@centfox/agent-team";
import type { RegisteredNewSessionContext } from "@shared/store/plugin-atoms";
import { describe, expect, it } from "vitest";
import { resolveNewSessionContexts } from "./new-session-context-activation";

function contribution(overrides: Partial<RegisteredNewSessionContext> = {}): RegisteredNewSessionContext {
	return {
		pluginId: "centfox-ui-design",
		pluginName: "Centfox 设计",
		contextId: "centfox-ui-design:design-resources",
		label: "设计资源",
		activateWhen: { skills: ["centfox-ui-design"] },
		width: "input",
		render: () => null,
		order: 0,
		canReadDraft: true,
		...overrides,
	};
}

describe("new session context activation", () => {
	it("activates on a mentioned skill and reports which ones matched", () => {
		const active = resolveNewSessionContexts({
			contributions: [contribution()],
			mentionedSkills: ["centfox-ui-design", "something-else"],
		});

		expect(active).toHaveLength(1);
		expect(active[0]?.mentionedSkills).toEqual(["centfox-ui-design"]);
	});

	it("activates on a mentioned MCP server", () => {
		const active = resolveNewSessionContexts({
			contributions: [contribution({ activateWhen: { mcpServers: ["figma"] } })],
			mentionedMcpServers: ["figma"],
		});

		expect(active.map((entry) => entry.mentionedMcpServers)).toEqual([["figma"]]);
	});

	it("stays hidden when nothing the plugin declared is mentioned", () => {
		expect(resolveNewSessionContexts({ contributions: [contribution()], mentionedSkills: ["notes"] })).toEqual([]);
		expect(resolveNewSessionContexts({ contributions: [contribution()] })).toEqual([]);
	});

	it("no longer activates on an agent condition", () => {
		const legacy = contribution({ activateWhen: { agents: ["designer"] } });

		expect(resolveNewSessionContexts({ contributions: [legacy], mentionedSkills: ["designer"] })).toEqual([]);
	});

	it("keeps one plugin's several tabs adjacent and in registration order", () => {
		const first = contribution({ contextId: "centfox-ui-design:a", order: 0 });
		const second = contribution({ contextId: "centfox-ui-design:b", order: 1 });
		const other = contribution({ pluginId: "another-plugin", contextId: "another-plugin:notes" });

		const active = resolveNewSessionContexts({
			contributions: [second, other, first],
			mentionedSkills: ["centfox-ui-design"],
		});

		expect(active.map((entry) => entry.contribution.contextId)).toEqual([
			"another-plugin:notes",
			"centfox-ui-design:a",
			"centfox-ui-design:b",
		]);
	});
});
