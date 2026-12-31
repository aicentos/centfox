import { describe, expect, it } from "vitest";
import { findViolations, valueEdges } from "./check-renderer-reachable-imports.mjs";

describe("renderer reachable imports guard", () => {
	it("keeps type-only and subpath imports, flags main-barrel value imports", () => {
		const source = [
			'import type { ConversationDocument } from "@centfox/runtime-core";',
			'import { type Message, streamSimple } from "@centfox/ai";',
			'import { ConversationDocumentBranchEntryTracker } from "@centfox/runtime-core/conversation";',
			'export { type GoalState } from "./contracts.js";',
			'export { CodingAgentGoalRuntime } from "./goal-runtime.js";',
		].join("\n");
		expect(valueEdges(source).map((edge) => edge.specifier)).toEqual([
			"@centfox/ai",
			"@centfox/runtime-core/conversation",
			"./goal-runtime.js",
		]);
	});

	it("passes the current renderer entries (v0.1.25 goal-runtime regression)", () => {
		expect(findViolations().violations).toEqual([]);
	});
});
