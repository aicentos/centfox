import { describe, expect, it, vi } from "vitest";

import {
	compareVersions,
	fallbackReleases,
	fetchLatestRelease,
	fetchLatestVersion,
	fetchReleaseHistory,
	fetchReleaseHistoryResult,
	mergeReleaseHistory,
	parseGitHubReleases,
	parseSiteReleases,
	releaseDate,
	parseLatestManifestVersion,
	parseReleaseNotes,
	githubReleaseAssets,
	versionHasIntelBuild,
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

describe("fetchLatestRelease", () => {
	it("默认以 GitHub Releases 最新版为准，带资产直链且不读备源清单", async () => {
		const fetchFn = vi.fn(async (input: string | URL | Request) => {
			expect(String(input)).toBe("https://api.github.com/repos/aicentos/centfox/releases/latest");
			return Response.json({
				tag_name: "v0.1.7",
				name: "Centfox 0.1.7",
				published_at: "2026-12-16T10:00:00Z",
				html_url: "https://github.com/aicentos/centfox/releases/tag/v0.1.7",
				assets: [
					{
						name: "Centfox-0.1.7-arm64.dmg",
						browser_download_url:
							"https://github.com/aicentos/centfox/releases/download/v0.1.7/Centfox-0.1.7-arm64.dmg",
						size: 456,
					},
				],
			});
		});

		const latest = await fetchLatestRelease("0.1.6", { fetchFn });
		expect(latest).toMatchObject({ version: "0.1.7", source: "github" });
		expect(latest.release?.assets[0].url).toContain("/releases/download/v0.1.7/Centfox-0.1.7-arm64.dmg");
		expect(fetchFn).toHaveBeenCalledTimes(1);
		await expect(fetchLatestVersion("0.1.6", { fetchFn })).resolves.toBe("0.1.7");
	});

	it("GitHub 不可用时降级更新源清单，并行读取三平台取最高版本", async () => {
		const fetchFn = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("api.github.com")) return new Response("rate limited", { status: 403 });
			const version = url.endsWith("latest-mac.yml") ? "0.1.7" : "0.1.6";
			return new Response(`version: ${version}\n`, { status: 200 });
		});

		await expect(fetchLatestRelease("0.1.6", { fetchFn })).resolves.toEqual({
			version: "0.1.7",
			source: "manifest",
		});
		expect(fetchFn.mock.calls.map(([url]) => String(url))).toEqual([
			"https://api.github.com/repos/aicentos/centfox/releases/latest",
			"https://dl.centfox.aicentos.com/app/latest.yml",
			"https://dl.centfox.aicentos.com/app/latest-mac.yml",
			"https://dl.centfox.aicentos.com/app/latest-linux.yml",
		]);
	});

	it("GitHub 坏数据与部分清单失败时仍用其余清单，全部失败才回退构建时版本", async () => {
		const partial = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url.includes("api.github.com")) return Response.json({ tag_name: "nightly" });
			if (url.endsWith("latest.yml")) throw new Error("offline");
			return new Response("version: 0.1.8\n", { status: 200 });
		});
		await expect(fetchLatestRelease("0.1.6", { fetchFn: partial })).resolves.toEqual({
			version: "0.1.8",
			source: "manifest",
		});

		const failing = vi.fn(async () => new Response("nope", { status: 503 }));
		await expect(fetchLatestRelease("0.1.6", { fetchFn: failing })).resolves.toEqual({
			version: "0.1.6",
			source: "fallback",
		});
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

	it("Intel 包只拼到 v0.1.17，v0.1.18 起不拼死链", () => {
		// 回归用例：v0.1.18 起默认不打 x64，按命名约定拼出的 Intel 链接是 404。
		expect(versionHasIntelBuild("0.1.17")).toBe(true);
		expect(versionHasIntelBuild("0.1.18")).toBe(false);
		expect(versionHasIntelBuild("0.1.22")).toBe(false);
		const names = (version: string) => githubReleaseAssets(version).map((asset) => asset.name);
		expect(names("0.1.17")).toContain("Centfox-0.1.17.dmg");
		expect(names("0.1.17")).toContain("Centfox-0.1.17-mac.zip");
		expect(names("0.1.22")).not.toContain("Centfox-0.1.22.dmg");
		expect(names("0.1.22")).not.toContain("Centfox-0.1.22-mac.zip");
		expect(names("0.1.22")).toHaveLength(8);
		expect(fallbackReleases("0.1.22")[0].assets.map((asset) => asset.name)).not.toContain(
			"Centfox-0.1.22.dmg",
		);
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

describe("parseReleaseNotes", () => {
	const body = [
		"# Centfox 0.1.6",
		"",
		"## English",
		"",
		"### Improvements",
		"",
		"- **Faster cold start.** Heavy components load on demand, see [docs](https://example.test) and `config`.",
		"",
		"### Fixes",
		"",
		"- **IME fixed.** Enter no longer swallowed.",
		"",
		"## 中文",
		"",
		"### 改进",
		"",
		"- **冷启动更快。** 重型组件按需加载。",
		"  续行也并入同一条。",
		"",
		"### 修复",
		"",
		"- **输入法修复。** 选词回车不再被吞。",
	].join("\n");

	it("按语言切分并保留分类与条目短标题", () => {
		expect(parseReleaseNotes(body, "zh")).toEqual([
			{ title: "改进", items: [{ lead: "冷启动更快。", text: "重型组件按需加载。 续行也并入同一条。" }] },
			{ title: "修复", items: [{ lead: "输入法修复。", text: "选词回车不再被吞。" }] },
		]);
		const en = parseReleaseNotes(body, "en");
		expect(en.map((section) => section.title)).toEqual(["Improvements", "Fixes"]);
		expect(en[0].items[0]).toEqual({
			lead: "Faster cold start.",
			text: "Heavy components load on demand, see docs and config.",
		});
	});

	it("无语言分节时整篇解析，目标语言缺失时回退另一语言", () => {
		expect(parseReleaseNotes("### 修复\n\n- 修了个问题", "en")).toEqual([
			{ title: "修复", items: [{ text: "修了个问题" }] },
		]);
		expect(parseReleaseNotes("## 中文\n\n### 改进\n\n- **快。** 更快了。", "en")[0].items).toHaveLength(1);
	});

	it("空正文与纯标题返回空数组，页面走 GitHub 链接回退", () => {
		expect(parseReleaseNotes(undefined, "zh")).toEqual([]);
		expect(parseReleaseNotes("# Centfox 0.1.6\n", "zh")).toEqual([]);
	});

	it("GitHub 解析保留 Release 正文供页面展示更新内容", () => {
		const [release] = parseGitHubReleases([{ tag_name: "v0.1.6", body, assets: [] }]);
		expect(release.body).toBe(body);
		expect(parseReleaseNotes(release.body, "zh")).toHaveLength(2);
	});
});

describe("历史区数据同源（releases.json 优先）", () => {
	// 复现三处不一致的形态：GitHub 正文条数少于站内 notes、日期差一天。
	const site = parseSiteReleases([
		{ version: "0.1.6", date: "2026-12-16", body: "## 中文\n\n### 改进\n\n- 甲\n- 乙\n- 丙" },
		{ version: "0.1.2", date: "2026-12-15", body: "## 中文\n\n### 修复\n\n- 丁" },
		{ version: "bad", body: "x" },
		{ version: "0.1.1", body: "" },
	]);
	const github = parseGitHubReleases([
		{
			tag_name: "v0.1.6",
			published_at: "2026-12-16T04:29:00Z",
			body: "## 中文\n\n### 改进\n\n- 甲",
			assets: [
				{
					name: "Centfox-0.1.6-arm64.dmg",
					browser_download_url: "https://github.com/aicentos/centfox/releases/download/v0.1.6/Centfox-0.1.6-arm64.dmg",
					size: 789,
				},
			],
		},
		{
			tag_name: "v0.1.2",
			published_at: "2026-12-14T16:30:00Z",
			body: "## 中文\n\n### 修复\n\n- 旧",
			assets: [],
		},
		{
			tag_name: "v0.1.7",
			published_at: "2026-12-17T01:00:00Z",
			body: "## 中文\n\n### 新增\n\n- 还没进站的新版",
			assets: [],
		},
	]);

	it("站内解析过滤坏条目与空正文", () => {
		expect(site.map((entry) => entry.version)).toEqual(["0.1.6", "0.1.2"]);
	});

	it("正文与日期以 releases.json 为准，资产直链仍走 GitHub", () => {
		const merged = mergeReleaseHistory(site, github, "0.1.6");
		const v16 = merged.find((release) => release.version === "0.1.6");
		expect(parseReleaseNotes(v16?.body, "zh")[0].items).toHaveLength(3);
		expect(releaseDate(v16 ?? {})).toBe("2026-12-16");
		expect(v16?.assets[0]).toMatchObject({ size: 789 });
		expect(v16?.assets[0].url).toContain("/releases/download/v0.1.6/");
		// 0.1.2：GitHub 发布时间 UTC 是 12-14，站内 CHANGELOG 日期 12-15 为准。
		const v12 = merged.find((release) => release.version === "0.1.2");
		expect(releaseDate(v12 ?? {})).toBe("2026-12-15");
		expect(parseReleaseNotes(v12?.body, "zh")[0].items[0].text).toBe("丁");
	});

	it("notes 未进站的新版回退 GitHub 正文与 UTC 日期", () => {
		const merged = mergeReleaseHistory(site, github, "0.1.7");
		expect(merged[0].version).toBe("0.1.7");
		expect(parseReleaseNotes(merged[0].body, "zh")[0].items[0].text).toBe("还没进站的新版");
		expect(releaseDate(merged[0])).toBe("2026-12-17");
	});

	it("站内与 GitHub 都没有当前版时仍在列，走更新源直链", () => {
		const merged = mergeReleaseHistory(site, [], "0.1.8");
		expect(merged[0].version).toBe("0.1.8");
		expect(merged[0].assets[0].url).toContain("dl.centfox.aicentos.com");
		// 站内旧版没有 GitHub 资产时按命名约定拼 GitHub 直链。
		expect(merged.find((release) => release.version === "0.1.6")?.assets[0].url).toContain(
			"/releases/download/v0.1.6/",
		);
	});

	it("并行读站内与 GitHub；任一成功即合并，两个都失败才静态回退", async () => {
		const both = vi.fn(async (input: string | URL | Request) => {
			const url = String(input);
			if (url === "/download/releases.json") {
				return Response.json([{ version: "0.1.6", date: "2026-12-16", body: "## 中文\n\n- 站内正文" }]);
			}
			return Response.json([{ tag_name: "v0.1.6", body: "## 中文\n\n- GitHub 正文", assets: [] }]);
		});
		const merged = await fetchReleaseHistoryResult("0.1.6", { fetchFn: both });
		expect(merged.remote).toBe(true);
		expect(parseReleaseNotes(merged.releases[0].body, "zh")[0].items[0].text).toBe("站内正文");
		expect(both.mock.calls.map(([url]) => String(url))).toEqual([
			"/download/releases.json",
			"https://api.github.com/repos/aicentos/centfox/releases?per_page=30",
		]);

		const siteOnly = vi.fn(async (input: string | URL | Request) =>
			String(input) === "/download/releases.json"
				? Response.json([{ version: "0.1.6", date: "2026-12-16", body: "## 中文\n\n- 站内正文" }])
				: new Response("rate limited", { status: 403 }),
		);
		await expect(fetchReleaseHistoryResult("0.1.6", { fetchFn: siteOnly })).resolves.toMatchObject({ remote: true });

		const failing = vi.fn(async () => {
			throw new Error("offline");
		});
		await expect(fetchReleaseHistoryResult("0.1.6", { fetchFn: failing })).resolves.toMatchObject({ remote: false });
	});
});
