import type { RemoteProjectSummary, RemoteSessionSummary } from "@centfox/remote-control";
import type { Lang } from "./storage";

/**
 * 会话列表纯逻辑：项目筛选、搜索、相对时间。Sidebar 只管渲染，
 * 这里可单测。join key：session.projectCwd === project.cwd。
 */

export interface ProjectFacet {
	readonly cwd: string;
	readonly name: string;
	/** 当前会话列表里该项目的会话数（与筛选结果一致，不用桌面全量计数）。 */
	readonly count: number;
}

/**
 * 项目筛选面：桌面 project.list 的项目（保持其顺序）+ 会话里出现但
 * 项目列表没有的孤儿项目（追加在后）。计数按已拉到的会话算，
 * 点下去看到多少条就标多少，不拿 project.sessionCount 误导。
 */
export function projectFacets(
	projects: readonly RemoteProjectSummary[],
	sessions: readonly RemoteSessionSummary[],
): ProjectFacet[] {
	const counts = new Map<string, number>();
	for (const session of sessions) counts.set(session.projectCwd, (counts.get(session.projectCwd) ?? 0) + 1);
	const facets: ProjectFacet[] = projects.map((project) => ({
		cwd: project.cwd,
		name: project.name,
		count: counts.get(project.cwd) ?? 0,
	}));
	const known = new Set(facets.map((facet) => facet.cwd));
	for (const session of sessions) {
		if (!known.has(session.projectCwd)) {
			known.add(session.projectCwd);
			facets.push({
				cwd: session.projectCwd,
				name: session.projectName,
				count: counts.get(session.projectCwd) ?? 0,
			});
		}
	}
	return facets;
}

export interface SessionFilter {
	/** undefined = 全部项目。 */
	readonly projectCwd?: string;
	readonly query?: string;
}

/** 项目筛选 + 搜索（标题/项目名/预览/项目路径，大小写不敏感，多词 AND）。 */
export function filterSessions(
	sessions: readonly RemoteSessionSummary[],
	filter: SessionFilter,
): RemoteSessionSummary[] {
	const terms = (filter.query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
	return sessions.filter((session) => {
		if (filter.projectCwd && session.projectCwd !== filter.projectCwd) return false;
		if (terms.length === 0) return true;
		const haystack =
			`${session.title}\n${session.projectName}\n${session.preview ?? ""}\n${session.projectCwd}`.toLowerCase();
		return terms.every((term) => haystack.includes(term));
	});
}

export type RelativeTime =
	| { readonly kind: "justNow" }
	| { readonly kind: "minutesAgo"; readonly minutes: number }
	| { readonly kind: "hoursAgo"; readonly hours: number }
	| { readonly kind: "yesterday" }
	| { readonly kind: "date"; readonly at: number };

/**
 * 相对时间分档：刚刚（<1 分钟，含未来时间戳的时钟偏差）/ x 分钟前 /
 * x 小时前（同日）/ 昨天（上一自然日）/ 日期（更早）。
 * 昨天按自然日算不是 24 小时：昨晚 23 点到今早 1 点是「昨天」不是「2 小时前」。
 */
export function relativeTime(updatedAt: number, now: number): RelativeTime {
	const diffMs = now - updatedAt;
	if (diffMs < 60_000) return { kind: "justNow" };
	const startOfDay = (time: number) => {
		const date = new Date(time);
		date.setHours(0, 0, 0, 0);
		return date.getTime();
	};
	const dayDiff = Math.round((startOfDay(now) - startOfDay(updatedAt)) / 86_400_000);
	if (dayDiff <= 0) {
		const minutes = Math.floor(diffMs / 60_000);
		if (minutes < 60) return { kind: "minutesAgo", minutes };
		return { kind: "hoursAgo", hours: Math.floor(minutes / 60) };
	}
	if (dayDiff === 1) return { kind: "yesterday" };
	return { kind: "date", at: updatedAt };
}

/** 日期档格式化：同年省略年份（3月5日 / Mar 5），跨年带年份。 */
export function formatSessionDate(at: number, now: number, lang: Lang): string {
	const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
	return new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
		year: sameYear ? undefined : "numeric",
		month: lang === "zh" ? "numeric" : "short",
		day: "numeric",
	}).format(at);
}
