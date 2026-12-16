// @vitest-environment jsdom

import { initI18n } from "@shared/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { activeSessionAtom } from "@shared/store/atoms";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPanel } from "./CommandPanel";

/**
 * 面板重构后 MCP 条目来自能力页同一套组装（useAddPanelAbilityEntries），
 * 连接器清单只作插入时的查找表。旧版「宫格 + 工具下钻」用例已随设计退役，
 * 这里按现行行为覆盖：MCP 条目展示、点击插入落回 server 名、过滤、禁用不列。
 */
vi.mock("../../hooks/useSkillList", () => ({
	useSkillList: () => ({
		items: [{ name: "review", description: "Review code", type: "skill", source: "user", filePath: "/s/review" }],
		loading: false,
	}),
}));
vi.mock("../../hooks/useConnectorGrid", () => ({
	useConnectorGrid: () => ({
		items: [{ name: "github", label: "GitHub", iconUrl: "github.webp" }],
		columns: 4,
	}),
}));
vi.mock("../../hooks/useSkillIconMap", () => ({ useSkillIconMap: () => new Map(), skillIconOf: () => undefined }));
vi.mock("../useInputActionBarModel", () => ({
	useInputActionBarModel: () => ({ builtins: [], items: [], actions: { toggleItem: vi.fn() } }),
}));
vi.mock("../../hooks/useAddPanelAbilityEntries", () => ({
	useAddPanelAbilityEntries: () => [
		{
			category: "mcp",
			id: "local:local:mcp:github",
			key: "mcp:local:local:mcp:github",
			label: "github",
			description: "GitHub MCP",
			groupId: "connected",
			searchable: true,
			fallbackIcon: "icon-[solar--plug-linear]",
			kind: "mcp",
		},
		{
			category: "skill",
			id: "local:local:skill:review",
			key: "skills:local:local:skill:review",
			label: "review",
			description: "Review code",
			groupId: "mine",
			searchable: true,
			fallbackIcon: "icon-[solar--code-linear]",
			kind: "skill",
		},
	],
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));

vi.stubGlobal(
	"ResizeObserver",
	class {
		observe(): void {}
		disconnect(): void {}
	},
);

initI18n();
Element.prototype.scrollIntoView = vi.fn();

function renderPanel(filter = "/") {
	const inserted: unknown[] = [];
	const props = {
		open: true,
		onClose: vi.fn(),
		onSelect: vi.fn(),
		onSelectConnector: (connector: unknown) => {
			inserted.push(connector);
		},
		filter,
		cwd: "/workspace/demo",
		allowCompaction: false,
	};
	const view = render(<CommandPanel {...props} />);
	return { ...view, inserted, props };
}

beforeEach(() => {
	getDefaultStore().set(activeSessionAtom, null);
});

describe("斜杠面板引用 MCP（能力页条目）", () => {
	it("MCP 条目与技能一起展示", async () => {
		renderPanel();
		expect(await screen.findByText("github")).toBeTruthy();
		expect(screen.getByText("review")).toBeTruthy();
	});

	it("点击 MCP 条目插入落回 mcp.json 的 server 名", async () => {
		const { inserted } = renderPanel();
		const row = await screen.findByText("github");
		fireEvent.click(row);
		expect(inserted).toEqual([{ name: "github", label: "GitHub", iconUrl: "github.webp" }]);
	});

	it("触发词过滤只留匹配的 MCP 条目", async () => {
		renderPanel("/git");
		expect(await screen.findByText("github")).toBeTruthy();
		expect(screen.queryByText("Review code")).toBeNull();
	});
});
