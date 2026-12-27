import { describe, expect, it } from "vitest";
import { detectCliMode } from "./detect-cli-mode.js";

describe("detectCliMode", () => {
	it("detects one-shot CLI modes and the agent-rpc discriminator from argv", () => {
		expect(detectCliMode(["centfox"])).toBeNull();
		expect(detectCliMode(["centfox", "--ocr-pdf", "a.pdf"])).toBe("ocr");
		expect(detectCliMode(["centfox", "ocr", "img", "a.png"])).toBe("ocr");
		expect(detectCliMode(["centfox", "action", "search"])).toBe("action");
		expect(detectCliMode(["centfox", "pdf", "html-to-pdf"])).toBe("pdf");
		expect(detectCliMode(["centfox", "--html-to-pdf", "a.html"])).toBe("pdf");
		expect(detectCliMode(["centfox", "--help"])).toBe("help");
		expect(detectCliMode(["centfox", "--agent-rpc", "run"])).toBe("agent-rpc");
	});

	it("preserves parser precedence independent of argv order", () => {
		expect(detectCliMode(["centfox", "action", "--ocr-pdf", "x.pdf"])).toBe("ocr");
		expect(detectCliMode(["centfox", "--help", "action"])).toBe("action");
		expect(detectCliMode(["centfox", "--help", "pdf"])).toBe("pdf");
		expect(detectCliMode(["centfox", "--agent-rpc", "--help"])).toBe("help");
	});
});
