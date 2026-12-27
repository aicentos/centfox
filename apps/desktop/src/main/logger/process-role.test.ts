import { describe, expect, it } from "vitest";
import { resolveProcessRole } from "./process-role.js";

describe("resolveProcessRole", () => {
	it("maps shareable CLI argv to the matching log role with the same precedence as startup", () => {
		expect(resolveProcessRole(["centfox"])).toBe("gui");
		expect(resolveProcessRole(["centfox", "--ocr-pdf", "a.pdf"])).toBe("ocr-cli");
		expect(resolveProcessRole(["centfox", "action", "search"])).toBe("action-cli");
		expect(resolveProcessRole(["centfox", "pdf", "html-to-pdf"])).toBe("pdf-cli");
		expect(resolveProcessRole(["centfox", "--help"])).toBe("help-cli");
		expect(resolveProcessRole(["centfox", "--agent-rpc", "run"])).toBe("agent-rpc");
		expect(resolveProcessRole(["centfox", "action", "pdf", "ocr"])).toBe("ocr-cli");
	});
});
