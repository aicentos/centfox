import { describe, expect, it } from "vitest";
import { resolveDesktopBuildMatrix, toGithubOutput } from "./resolve-desktop-build-matrix.mjs";

describe("resolveDesktopBuildMatrix", () => {
	it("defaults to macos-arm64/windows/linux without x64 (tag push has no inputs)", () => {
		const resolved = resolveDesktopBuildMatrix({});
		expect(resolved.platforms.map(({ platform }) => platform)).toEqual(["macos-arm64", "windows", "linux"]);
		expect(resolved.promotePlatforms).toEqual(["windows", "mac", "linux"]);
		expect(resolved.macArches).toEqual(["arm64"]);
	});

	it("includes macos-x64 only when explicitly enabled, still requiring only arm64 for promote", () => {
		const resolved = resolveDesktopBuildMatrix({ macos_x64: "true" });
		expect(resolved.platforms.map(({ platform }) => platform)).toContain("macos-x64");
		expect(resolved.platforms.find(({ platform }) => platform === "macos-x64")).toMatchObject({
			runner: "macos-26-intel",
			command: "dist:mac:x64",
			macArch: "x64",
		});
		// x64 失败不阻塞 promote：必需架构仍只有 arm64。
		expect(resolved.macArches).toEqual(["arm64"]);
	});

	it("honours per-platform opt-out and x64-only mac builds", () => {
		const resolved = resolveDesktopBuildMatrix({ macos_arm64: "false", macos_x64: "true", linux: "false" });
		expect(resolved.platforms.map(({ platform }) => platform)).toEqual(["windows", "macos-x64"]);
		expect(resolved.promotePlatforms).toEqual(["windows", "mac"]);
		expect(resolved.macArches).toEqual(["x64"]);
	});

	it("rejects empty selection and non-boolean inputs", () => {
		expect(() =>
			resolveDesktopBuildMatrix({ macos_arm64: "false", windows: "false", linux: "false" }),
		).toThrow(/no platform selected/);
		expect(() => resolveDesktopBuildMatrix({ windows: "yes" })).toThrow(/must be true or false/);
	});

	it("serializes matrix and promote selection as GitHub outputs", () => {
		const output = toGithubOutput(resolveDesktopBuildMatrix({}));
		expect(output).toContain('build-matrix={"include":[');
		expect(output).toContain("promote-platforms=windows,mac,linux");
		expect(output).toContain("mac-arches=arm64");
	});
});
