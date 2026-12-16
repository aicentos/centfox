import { describe, expect, it, vi } from "vitest";

import {
	compareVersions,
	fallbackReleases,
	fetchLatestVersion,
	fetchReleaseHistory,
	parseGitHubReleases,
	parseLatestManifestVersion,
} from "../src/lib/release-info";

describe("parseLatestManifestVersion", () => {
	it("读取 electron-builder 清单顶层版本", () => {
		expect(parseLatestManifestVersion("version: 0.1.7\nfiles:\n  - url: Centfox-0.1.7.dmg\n")).toBe("0.1.7");
		expect(parseLatestManifestVersion('version: "v0.2.0-beta.1"\n')).toBe("0.2.0-beta.1");
	});

	it("拒绝缺失或非法版本", () => {
		expect(parseLatestManifestVersion("files: []\n")).toBeUndefined();
		expect(parseLatestManifestVersion("version: latest\n")).toBeUndefined();
	});
});

describe("fetchLatestVersion", () => {
	it("并行读取三平台清单并取最高版本", async () => {
		const fetchFn = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			const version = url.endsWith("latest-mac.yml") ? "0.1.7" : "0.1.6";
			return new Response(`version: ${version}\n`, { status: 200 });
		});

		await expect(fetchLatestVersion("0.1.6", { fetchFn })).resolves.toBe("0.1.7");
		expect(fetchFn).toHaveBeenCalledTimes(3);
		expect(fetchFn.mock.calls.map(([url]) => String(url))).toEqual([
			"https://dl.centfox.aicentos.com/app/latest.yml",
			"https://dl.centfox.aicentos.com/app/latest-mac.yml",
			"https://dl.centfox.aicentos.com/app/latest-linux.yml",
		]);
	});

	it("部分平台失败时仍使用其余清单，全部失败才回退", async () => {
		const partial = vi.fn(async (input: string | URL | Request) => {
			if (String(input).endsWith("latest.yml")) throw new Error("offline");
			return new Response("version: 0.1.8\n", { status: 200 });
		});
		await expect(fetchLatestVersion("0.1.6", { fetchFn: partial })).resolves.toBe("0.1.8");

		const failing = vi.fn(async () => new Response("nope", { status: 503 }));
		await expect(fetchLatestVersion("0.1.6", { fetchFn: failing })).resolves.toBe("0.1.6");
	});
});

describe("compareVersions", () => {
	it("按 semver 核心与预发布顺序比较", () => {
		expect(compareVersions("0.1.10", "0.1.9")).toBeGreaterThan(0);
		expect(compareVersions("0.2.0", "0.2.0-beta.1")).toBeGreaterThan(0);
		expect(compareVersions("0.2.0-beta.2", "0.2.0-beta.10")).toBeLessThan(0);
	});
});

describe("GitHub Releases 历史", () => {
	it("解析版本、日期与资产，并过滤草稿和坏条目", () => {
		const releases = parseGitHubReleases([
			{
				tag_name: "v0.1.5",
				name: "Centfox 0.1.5",
				published_at: "2026-12-15T10:00:00Z",
				html_url: "https://github.com/aicentos/centfox/releases/tag/v0.1.5",
				assets: [
					{
						name: "Centfox-0.1.5-arm64.dmg",
						browser_download_url:
							"https://github.com/aicentos/centfox/releases/download/v0.1.5/Centfox-0.1.5-arm64.dmg",
						size: 123,
					},
					{ name: "bad", browser_download_url: "http://example.test/bad" },
				],
			},
			{ tag_name: "v0.1.6", draft: true, assets: [] },
			{ tag_name: "nightly", assets: [] },
			null,
		]);

		expect(releases).toHaveLength(1);
		expect(releases[0]).toMatchObject({ version: "0.1.5", publishedAt: "2026-12-15T10:00:00Z" });
		expect(releases[0].assets).toEqual([
			{
				name: "Centfox-0.1.5-arm64.dmg",
				url: "https://github.com/aicentos/centfox/releases/download/v0.1.5/Centfox-0.1.5-arm64.dmg",
				size: 123,
			},
		]);
	});

	it("API 成功时使用远程历史，失败时回退已知版本且包含当前版本", async () => {
		const remote = vi.fn(async () =>
			Response.json([
				{
					tag_name: "v0.1.7",
					published_at: "2026-12-16T10:00:00Z",
					html_url: "https://github.com/aicentos/centfox/releases/tag/v0.1.7",
					assets: [],
				},
			]),
		);
		await expect(fetchReleaseHistory("0.1.6", { fetchFn: remote })).resolves.toMatchObject([
			{ version: "0.1.7" },
			{ version: "0.1.6" },
		]);
		expect(remote).toHaveBeenCalledWith(
			"https://api.github.com/repos/aicentos/centfox/releases?per_page=30",
			expect.objectContaining({ cache: "no-store" }),
		);

		const failing = vi.fn(async () => {
			throw new Error("offline");
		});
		const fallback = await fetchReleaseHistory("0.1.7", { fetchFn: failing });
		expect(fallback.map((release) => release.version)).toEqual([
			"0.1.7",
			"0.1.6",
			"0.1.5",
			"0.1.4",
			"0.1.3",
			"0.1.2",
			"0.1.1",
			"0.1.0",
		]);
		expect(fallback[1].assets[0].url).toContain("/releases/download/v0.1.6/Centfox-0.1.6-arm64.dmg");
	});

	it("静态回退每版都带各平台安装包", () => {
		for (const release of fallbackReleases("0.1.6")) {
			expect(release.assets).toHaveLength(10);
			expect(release.assets.map((asset) => asset.name)).toEqual(
				expect.arrayContaining([
					expect.stringContaining(".dmg"),
					expect.stringContaining(".exe"),
					expect.stringContaining(".AppImage"),
				]),
			);
		}
	});
});
