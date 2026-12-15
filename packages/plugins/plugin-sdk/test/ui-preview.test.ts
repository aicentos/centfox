import { describe, expect, it } from "vitest";
import type { PluginPreviewAgentContext, PluginPreviewFile, PluginPreviewReadOptions } from "../src/ui.js";

describe("file preview SDK contract", () => {
	it("read options and agent contexts are constructible", async () => {
		const opts: PluginPreviewReadOptions = { maxBytes: 1024, offset: 0, limit: 512 };
		const file: PluginPreviewFile = {
			path: null, name: "a.csv", extension: "csv", mime: "text/csv", size: 3,
			readText: async (o) => `opts:${o?.limit}`,
			readBytes: async () => new ArrayBuffer(0),
			getUrl: () => "",
			watch: () => ({ dispose() {} }),
		};
		expect(await file.readText(opts)).toBe("opts:512");
		const ctx: PluginPreviewAgentContext = { kind: "table-region", text: "a\tb", range: { startRow: 0, startColumn: 0, endRow: 1, endColumn: 1 } };
		expect(ctx.kind).toBe("table-region");
	});
});
