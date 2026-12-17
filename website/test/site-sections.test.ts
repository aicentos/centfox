// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { renderPage } from "./render";

/** 取某个 `data-section` 包裹的区块标记。 */
function section(markup: string, name: string): string {
	const from = markup.indexOf(`data-section="${name}"`);
	expect(from, `缺少 ${name} 区块`).toBeGreaterThanOrEqual(0);
	const start = markup.lastIndexOf("<section", from);
	const end = markup.indexOf("</section>", from);
	return markup.slice(start, end);
}


const home = renderPage("home");
const features = renderPage("features");
const download = renderPage("download");
const about = renderPage("about");

/**
 * 断言的是渲染结果里的内容与事实，不是某个类名或版式——版式可以继续对齐参考站，
 * 这些不能丢。
 */
describe("产品首页", () => {
	it("区块顺序为 隐私 / 走查 / 扩展 / 知识库 / FAQ", () => {
		const marks = ["你的数据。", "看见工作如何", "天生可扩展。", "你已有的资料", "开始使用前"].map((text) =>
			home.indexOf(text),
		);
		expect(marks.every((index) => index >= 0)).toBe(true);
		expect([...marks].sort((a, b) => a - b)).toEqual(marks);
	});

	it("首屏是「文字 + 吉祥物」两栏，服务商条循环滚动", () => {
		// 首屏现在挂着雪景舞台（class="hero stage"），所以按前缀匹配而不是整串相等
		const start = home.indexOf('class="hero');
		expect(start).toBeGreaterThan(-1);
		const hero = home.slice(start, home.indexOf("你的数据。"));
		expect(hero).toContain("/mascot/hero.webp");
		expect(hero).toContain('class="hero__marquee-track"');
		// 跑马灯靠两份相同清单首尾相接，缺一份就会在拼接处出现空档。
		expect([...hero.matchAll(/class="provider-strip"/g)]).toHaveLength(2);
	});

	it("生态区中心是角色本身，左右两列分别接技能与插件", () => {
		const html = section(home, "ecosystem");
		expect(html).toContain('class="eco__hub reveal"');
		expect(html).toContain("/mascot/icon.webp");
		for (const name of ["研究", "数据智能", "自动化", "内置插件", "官方可选插件", "社区与自定义"]) {
			expect(html).toContain(name);
		}
	});

	it("知识库用文件卡 + 角色，过程四步在同一块面板里", () => {
		const html = section(home, "knowledge");
		expect(html).toContain("/mascot/laptop.webp");
		expect([...html.matchAll(/class="kb-card__row"/g)]).toHaveLength(5);
		expect(html).toContain('class="kb-panel is-active"');
	});

	it("收尾用五张角色片子拼贴，并给出两个入口", () => {
		const html = section(home, "closing");
		expect([...html.matchAll(/class="collage__frame /g)]).toHaveLength(5);
		for (const name of ["laptop", "headphones", "tea", "dumbbell", "sleep"]) {
			expect(html).toContain(`/mascot/${name}.webp`);
		}
		expect(html).toContain("你好，我叫小狐狸");
		expect(html).toContain('href="/download"');
		expect(html).toContain("centfox.aicentos.com/docs");
		expect(html).not.toContain("maomaochong-ai/open-astravia");
	});

	it("首屏有可读的产品主张与下载入口", () => {
		const h1 = home.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
		const text = (h1?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
		// h1 分两行：第一行「硬核 Harness 平台，」，第二行是那句「顺手到不想关。」。
		// 品牌名不在标题里重复，框选只框住 Harness 这个词。
		expect(text).toContain("硬核");
		expect(text).toContain("Harness 平台");
		expect(text).not.toContain("Centfox");
		expect(text).toContain("顺手到不想关");
		expect(home.slice(0, home.indexOf("你的数据。"))).toContain('href="/download"');
	});

	it("任务走查是五个步骤，面板还原真实客户端并自动演示", () => {
		const html = section(home, "journey");
		expect([...html.matchAll(/class="step-card[ "]/g)]).toHaveLength(5);
		expect(html).toContain("提出需求");
		expect(html).toContain("知识沉淀");
		// 默认停在第 1 步：面板是产品里真实存在的新会话页，而不是自造的模板卡片。
		expect(html).toContain('class="appwin"');
		expect(html).toContain("向 Centfox 提问，使用 / 唤出技能，@ 引用文件");
		expect(html).toContain("沙盒受限");
		// 自动演示默认开启，服务端就该输出播放态；开启「减少动态效果」时由客户端改为暂停。
		expect(html).toContain("自动演示中");
		expect(html).toContain('aria-pressed="true"');
	});

	it("扩展区是三段面板 + 连接图 + 12 个预装插件", () => {
		const html = section(home, "ecosystem");
		expect([...html.matchAll(/class="rail-panel[ "]/g)]).toHaveLength(3);
		expect(html).toContain("构建技能");
		expect(html).toContain("用插件扩展");
		expect(html).toContain("连接工具");
		expect(html).toContain("SKILL.md");
		expect([...html.matchAll(/src="\/plugins\/[^"]+"/g)]).toHaveLength(12);
		expect(html).toContain("/plugins/data-viewer.png");
		expect(html).toContain("centfox-plugins");
		expect(html).toContain('class="orbit__links"');
	});

	it("知识库是四步流程，并说明数据留在本机", () => {
		const html = section(home, "knowledge");
		for (const label of ["放入", "整理", "找到", "回答"]) {
			expect(html).toContain(label);
		}
		expect(html).toContain("永不用于训练模型");
		expect(html).toContain("资料在你这边");
	});

	it("Aicentos 接入段讲清粘贴 Key、双协议与自动拉取模型", () => {
		const html = section(home, "aicentos");
		expect(html).toContain("粘贴 Aicentos Key，即刻开工。");
		expect(html).toContain("Claude 格式走 https://aicentos.com");
		expect(html).toContain("OpenAI 格式走 https://aicentos.com/v1");
		expect(html).toContain("自动拉取 Aicentos 可用模型列表");
	});

	it("FAQ 是五个问题，默认回答第一个", () => {
		const html = section(home, "faq");
		expect([...html.matchAll(/class="faq-q(?=[ "])/g)]).toHaveLength(5);
		expect(html).toContain("什么是 Centfox？");
		// 默认展开第一条：会话区里应当已经带着它的回答。
		expect(html).toContain("本地优先的 AI Agent 桌面应用");
	});
});

describe("最近更新特性区", () => {
	it("主页系统展示 近几个版本新特性，卡片链到专题页与文档", () => {
		const html = section(home, "whats-new");
		expect([...html.matchAll(/class="whats-new-card reveal"/g)]).toHaveLength(12);
		for (const text of [
			"统一文件预览与动态推荐",
			"会话迁移：五家导入",
			"Git worktree 会话隔离",
			"Web 远程控制",
			"Codemode",
			"插件声明式主题",
			"自动化预检",
			"Goal 目标模式",
			"更新中心",
			"首启向导：一键导入 Key",
			"视频生成插件",
			"Magpie 接入",
		]) {
			expect(html).toContain(text);
		}
		for (const href of [
			'href="/session-migration"',
			'href="/worktree"',
			'href="/remote-control"',
			'href="/compare"',
			"https://centfox.aicentos.com/docs/product/file-preview/",
			"https://centfox.aicentos.com/docs/product/codemode/",
			"https://centfox.aicentos.com/docs/product/goal/",
			"https://centfox.aicentos.com/docs/product/update-center/",
			"https://centfox.aicentos.com/docs/product/magpie/",
			"https://centfox.aicentos.com/docs/getting-started/first-run/",
		]) {
			expect(html).toContain(href);
		}
	});

	it("口径真实：Magpie 未发布 npm 只指引设置，构建未签名明说", () => {
		const html = section(home, "whats-new");
		expect(html).toContain("尚未发布到 npm");
		expect(html).toContain("接入状态与引导在设置里查看");
		expect(html).not.toContain("magpie plugin add");
		expect(html).toContain("构建目前未签名");
	});

	it("功能页共用同一特性区", () => {
		const html = section(features, "whats-new");
		expect([...html.matchAll(/class="whats-new-card reveal"/g)]).toHaveLength(12);
		expect(html).toContain("会话迁移：五家导入");
		expect(html).toContain("自动化预检");
	});
});

describe("首页扫码直达区", () => {
	it("二维码指向 Web 版配对入口，步骤中英口径一致", () => {
		const html = section(home, "pairing");
		expect(html).toContain('src="/qr-app.svg"');
		expect(html).toContain('href="https://app.centfox.aicentos.com"');
		expect(html).toContain("手机扫码连电脑");
		expect(html).toContain("手机扫码打开 Web 端");
		expect(html).toContain("设置 → 远程连接");
		expect(html).toContain("输入连接码完成配对");
		expect(html).toContain("已在手机上？直接打开配对");
	});
});

describe("功能页", () => {
	it("Work / Coding 两档切换，默认 Work", () => {
		expect(features).toContain("让 Centfox 协助你的日常工作");
		// 两档按钮始终渲染，默认选中 Work。
		expect(features).toContain(">Work</span>");
		expect(features).toContain(">Coding</span>");
		expect(features).toMatch(/aria-selected="true"/);
	});

	it("四条日常事务都给出 mock", () => {
		for (const label of ["邮件处理", "文档撰写", "表格整理", "日程与待办"]) {
			expect(features).toContain(label);
		}
		expect(features).toContain("收件箱");
	});

	it("Work 侧包含多形态回答、批量任务与能力广场", () => {
		expect(features).toContain("丰富的回答");
		expect(features).toContain("上百个任务一次交给 Centfox");
		expect(features).toContain("能力广场");
	});

	it("共用区块包含统一文件预览与官方可选插件", () => {
		for (const text of ["统一文件预览", "四款官方预装预览插件", "没有渲染器时，动态推荐安装", "centfox-plugins", "model3d-viewer"]) {
			expect(features).toContain(text);
		}
	});

	it("共用区块：并行工作流、主动澄清、工具箱", () => {
		expect(features).toContain("把大任务拆成可并行的子任务");
		expect(features).toContain("遇到分叉，先问你，而不是瞎猜");
		expect(features).toContain("为日常工作与开发打造的完整工具箱");
		expect([...features.matchAll(/class="tool-card reveal"/g)]).toHaveLength(16);
	});
});

describe("下载页", () => {
	it("首屏是居中的大标题与推荐版本", () => {
		expect(download).toContain('<h1 class="dl-hero__title reveal">下载</h1>');
		expect(download).toContain('id="dlPrimary"');
		expect(download).toContain('id="dlPrimaryText"');
	});

	it("桌面三平台的下载入口都在，收在主按钮与「其他版本」里", () => {
		for (const ext of [".dmg", "-win-x64.exe", ".AppImage"]) {
			expect(download).toContain(ext);
		}
		expect(download).toContain("其他版本");
		expect(download).toContain('id="dlMobile"');
		expect(download).toContain('id="mobIosHref"');
		expect(download).toContain('id="mobAndroidHref"');
	});

	it("平台矩阵不再单独铺一屏，改成一段说明加下来", () => {
		expect(download).toContain("第一次装上它，可能遇到的几件事");
		expect(download).not.toContain("dl-matrix");
	});

	it("首屏明示 UA 识别结果并高亮推荐行，未签名解法不埋页底", () => {
		// jsdom UA 无 Mac/Win 字样，识别为 Linux：推荐行应是 AppImage 且整行高亮。
		expect(download).toContain('id="dlDetected"');
		expect(download).toContain("已识别你的设备：Linux x64");
		expect(download).toContain('class="dl__others-item is-detected"');
		expect(download).toContain("为你推荐");
		// 未签名提示按系统前置（mac/win 由 lib 单测覆盖），页底 FAQ 同步具体步骤。
		expect(download).toContain("右键（或 Control 点击）Centfox");
		expect(download).toContain("仍要运行");
	});

	it("手机端文案说清楚签名与配对，不再罗列多余步骤", () => {
		expect(download).toContain("Apple ID 签名");
		expect(download).toContain("手机扫码连接");
	});
});

describe("关于页", () => {
	it("是独立页面，四个编号段落都在", () => {
		expect(about).toContain("大家好，我叫小狐狸");
		expect(about).toContain("为真实工作而生的桌面 AI Agent");
		for (const num of ["01", "02", "03", "04"]) {
			expect(about).toContain(`>${num}</span>`);
		}
		expect(about).toContain("如何扩展工作台");
	});

	it("不插图：关于页只讲文字，深浅主题的截图留在首页", () => {
		expect(about).not.toContain("/app/app-dark.webp");
		expect(about).not.toContain("/plugins/");
	});
});

describe("品牌口径", () => {
	it("任何页面都不出现竞品名称或衍生表述", () => {
		for (const page of [home, features, download, about]) {
			expect(page).not.toMatch(/Vetta|Vivi|openvetta|源码一直公开|源码可自行核对/i);
		}
	});

	it("介绍密钥用法和本地优先，不宣称开源", () => {
		expect(home).toContain("Aicentos Key");
		expect(home).not.toMatch(/开源|Apache-2.0/);
		expect(home).toContain("一切跑在你自己的机器上。");
	});

	it("旧品牌名不再出现，上游署名只在关于页保留一处", () => {
		for (const page of [home, features, download, about]) {
			expect(page).not.toContain("星轨");
		}
		for (const page of [home, features, download]) {
			expect(page).not.toContain("maomaochong-ai/open-astravia");
		}
		expect(about).toContain("基于开源项目");
		expect(about).toContain("Open Astravia");
		expect([...about.matchAll(/maomaochong-ai\/open-astravia/g)]).toHaveLength(1);
		expect(about).toContain("centfox.aicentos.com/docs");
	});
});
