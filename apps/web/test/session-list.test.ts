import type { RemoteProjectSummary, RemoteSessionSummary } from "@centfox/remote-control";
import { describe, expect, it } from "vitest";
import { filterSessions, formatSessionDate, projectFacets, relativeTime } from "../src/lib/session-list";

const session = (patch: Partial<RemoteSessionSummary>): RemoteSessionSummary => ({
	id: "s",
	projectCwd: "/work/alpha",
	projectName: "alpha",
	title: "标题",
	updatedAt: 0,
	status: "idle",
	live: false,
	...patch,
});

const sessions: RemoteSessionSummary[] = [
	session({ id: "s1", title: "Fix Login Bug", preview: "auth token expired" }),
	session({ id: "s2", title: "写周报", projectCwd: "/work/beta", projectName: "beta", preview: "本周进展" }),
	session({ id: "s3", title: "login 页面改版", preview: "新版式" }),
];

const projects: RemoteProjectSummary[] = [
	{ cwd: "/work/alpha", name: "alpha", kind: "project", sessionCount: 99 },
	{ cwd: "/work/gamma", name: "gamma", kind: "project", sessionCount: 5 },
];

describe("projectFacets", () => {
	it("桌面项目顺序优先，计数按已拉会话，孤儿项目追加", () => {
		expect(projectFacets(projects, sessions)).toEqual([
			{ cwd: "/work/alpha", name: "alpha", count: 2 },
			{ cwd: "/work/gamma", name: "gamma", count: 0 },
			{ cwd: "/work/beta", name: "beta", count: 1 },
		]);
	});
});

describe("filterSessions", () => {
	it("项目筛选按 projectCwd join", () => {
		expect(filterSessions(sessions, { projectCwd: "/work/alpha" }).map((s) => s.id)).toEqual(["s1", "s3"]);
		expect(filterSessions(sessions, {}).map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
	});

	it("搜索匹配标题/项目/预览，大小写不敏感，多词 AND", () => {
		expect(filterSessions(sessions, { query: "LOGIN" }).map((s) => s.id)).toEqual(["s1", "s3"]);
		expect(filterSessions(sessions, { query: "beta" }).map((s) => s.id)).toEqual(["s2"]);
		expect(filterSessions(sessions, { query: "token" }).map((s) => s.id)).toEqual(["s1"]);
		expect(filterSessions(sessions, { query: "login bug" }).map((s) => s.id)).toEqual(["s1"]);
		expect(filterSessions(sessions, { query: "  " })).toHaveLength(3);
	});

	it("项目与搜索叠加", () => {
		expect(filterSessions(sessions, { projectCwd: "/work/beta", query: "login" })).toHaveLength(0);
	});
});

describe("relativeTime", () => {
	const now = new Date(2026, 11, 15, 14, 30).getTime();
	it("刚刚/x 分钟前/x 小时前（含未来时间戳）", () => {
		expect(relativeTime(now - 30_000, now)).toEqual({ kind: "justNow" });
		expect(relativeTime(now + 60_000, now)).toEqual({ kind: "justNow" });
		expect(relativeTime(now - 5 * 60_000, now)).toEqual({ kind: "minutesAgo", minutes: 5 });
		expect(relativeTime(now - 3 * 3_600_000, now)).toEqual({ kind: "hoursAgo", hours: 3 });
	});

	it("昨天按自然日，跨年更早走日期", () => {
		const lastNight = new Date(2026, 11, 14, 23, 0).getTime();
		const earlyToday = new Date(2026, 11, 15, 1, 0).getTime();
		expect(relativeTime(lastNight, earlyToday)).toEqual({ kind: "yesterday" });
		const older = new Date(2026, 10, 1, 9, 0).getTime();
		expect(relativeTime(older, now)).toEqual({ kind: "date", at: older });
	});

	it("日期格式化同年省年份、跨年带年份，中英", () => {
		const sameYear = new Date(2026, 2, 5).getTime();
		expect(formatSessionDate(sameYear, now, "zh")).toContain("3");
		expect(formatSessionDate(sameYear, now, "zh")).not.toContain("2026");
		expect(formatSessionDate(sameYear, now, "en")).toContain("Mar");
		const lastYear = new Date(2025, 2, 5).getTime();
		expect(formatSessionDate(lastYear, now, "zh")).toContain("2025");
		expect(formatSessionDate(lastYear, now, "en")).toContain("2025");
	});
});
