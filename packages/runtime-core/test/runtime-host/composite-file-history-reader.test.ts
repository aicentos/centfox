import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "../../src/contracts.js";
import { CompositeRuntimeSessionFileHistoryReader } from "../../src/runtime-host/session-services.js";

function marker(customType: string): HistoryEntry[] {
	return [{ type: "custom_marker", customType, timestamp: customType }];
}

describe("CompositeRuntimeSessionFileHistoryReader", () => {
	it("routes to the first reader that can read the path", async () => {
		const reader = new CompositeRuntimeSessionFileHistoryReader([
			{
				canRead: async (path) => path.endsWith("native.conversation.jsonl"),
				read: async () => ({ history: marker("native") }),
			},
			{
				canRead: async () => true,
				read: async () => ({ history: marker("fallback") }),
			},
		]);

		expect((await reader.read("C:/sessions/native.conversation.jsonl")).history).toEqual(marker("native"));
		expect((await reader.readAsync("C:/sessions/legacy.jsonl")).history).toEqual(marker("fallback"));
		expect(await reader.canRead("C:/sessions/legacy.jsonl")).toBe(true);
	});

	it("rejects a path no reader owns, on both entries", async () => {
		const reader = new CompositeRuntimeSessionFileHistoryReader([
			{ canRead: async (path) => path.endsWith("legacy.jsonl"), read: async () => ({ history: [] }) },
		]);

		await expect(reader.read("C:/sessions/unknown.data")).rejects.toThrow(/no runtime session history reader/i);
		await expect(reader.readAsync("C:/sessions/unknown.data")).rejects.toThrow(/no runtime session history reader/i);
		expect(await reader.canRead("C:/sessions/unknown.data")).toBe(false);
	});
});
