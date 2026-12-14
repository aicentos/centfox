import { afterEach, describe, expect, it, vi } from "vitest";

async function loadWithBasePath(value: string | undefined) {
	vi.resetModules();
	if (value === undefined) vi.unstubAllEnvs();
	else vi.stubEnv("NEXT_PUBLIC_DOCS_BASE_PATH", value);
	return import("../lib/base-path");
}

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

describe("withBasePath", () => {
	it("prefixes root-relative assets when mounted under /docs", async () => {
		const { withBasePath } = await loadWithBasePath("/docs");
		expect(withBasePath("/images/centfox-app-icon.webp")).toBe("/docs/images/centfox-app-icon.webp");
		expect(withBasePath("/favicon.svg")).toBe("/docs/favicon.svg");
		expect(withBasePath("/llms.txt")).toBe("/docs/llms.txt");
	});

	it("does not double-prefix or touch external/anchor links", async () => {
		const { withBasePath } = await loadWithBasePath("/docs");
		expect(withBasePath("/docs/product/mcp/")).toBe("/docs/product/mcp/");
		expect(withBasePath("https://centfox.aicentos.com/download")).toBe("https://centfox.aicentos.com/download");
		expect(withBasePath("//cdn.example.test/x.png")).toBe("//cdn.example.test/x.png");
		expect(withBasePath("#section")).toBe("#section");
		expect(withBasePath("mailto:aicentos.ai@gmail.com")).toBe("mailto:aicentos.ai@gmail.com");
	});

	it("is a no-op in root-mounted SSR mode", async () => {
		const { withBasePath } = await loadWithBasePath("");
		expect(withBasePath("/images/fox-guide.svg")).toBe("/images/fox-guide.svg");
	});
});
