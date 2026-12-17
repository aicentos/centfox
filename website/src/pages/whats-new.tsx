import type { CSSProperties } from "react";
import {
	Braces,
	Clapperboard,
	FileSearch,
	GitBranch,
	History,
	KeyRound,
	ListChecks,
	MonitorSmartphone,
	Palette,
	Puzzle,
	RefreshCw,
	Target,
	type LucideIcon,
} from "lucide-react";
import { useTr } from "../app/i18n";
import { ExternalLink, Icon, Link } from "../app/ui";
import "./whats-new.css";

/* 最近更新特性区：主页与功能页共用同一份清单，避免两处说法漂移。
 * 每张卡片链到专题页或文档；文档 slug 与 apps/docs-site/content 实际路径对齐，
 * 会话迁移 / worktree / Codemode / Goal / 更新中心 / Magpie / 首启向导为并行补齐的新页。
 * 口径：magpie-centfox 尚未发布到 npm，只指引到设置里的接入引导，不写安装命令；
 * 构建未签名在导语里明说。 */

type WhatsNewItem = {
	title: string;
	desc: string;
	href: string;
	external?: boolean;
	linkLabel: string;
	icon: LucideIcon;
};

const ITEMS: WhatsNewItem[] = [
	{
		title: "统一文件预览与动态推荐",
		desc: "Office、媒体、SVG 与数据文件共用一套预览；本地缺渲染器时，去官方插件源与能力市场找真实上架的插件「安装并打开」，3D 模型（GLB / GLTF / OBJ / STL / FBX / PLY）就是这样装的。两边都没有，就如实提示暂不支持。",
		href: "https://centfox.aicentos.com/docs/product/file-preview/",
		external: true,
		linkLabel: "看文件预览文档",
		icon: FileSearch,
	},
	{
		title: "会话迁移：五家导入",
		desc: "并行只读扫描 Claude Code、Codex、Gemini、OpenCode、OpenClaw 的本机会话，筛选、预览后导入继续聊，工具调用与结果一并映射；自有会话可导出 Markdown / JSON 或批量包换机迁移。",
		href: "/session-migration",
		linkLabel: "看会话迁移专题",
		icon: History,
	},
	{
		title: "Git worktree 会话隔离",
		desc: "会话在独立 worktree 里跑，可从新分支或 PR 开始、AI 起分支名；改动应用回项目可撤销，冲突交给 Agent，删除留快照可恢复，闲置按时长或数量自动清理。",
		href: "/worktree",
		linkLabel: "看 worktree 专题",
		icon: GitBranch,
	},
	{
		title: "Web 远程控制",
		desc: "浏览器扫码、连接码或配对链接连上桌面端：查看会话、新建任务、传附件、离线排队、文件只读预览与远程桌面，任务仍跑在你自己的机器上。",
		href: "/remote-control",
		linkLabel: "看远程控制专题",
		icon: MonitorSmartphone,
	},
	{
		title: "Codemode",
		desc: "Agent 把多步工具调用写成一段脚本在沙箱里跑，循环与过滤在脚本内完成，只回传需要的结果；嵌套调用仍走同样的校验与审批。已转正并默认优先。",
		href: "https://centfox.aicentos.com/docs/product/codemode/",
		external: true,
		linkLabel: "看 Codemode 文档",
		icon: Braces,
	},
	{
		title: "插件声明式主题",
		desc: "插件在清单里声明配色主题、背景与装饰件，都是数据不是代码；用户在「设置 → 外观」里分别挑选，选中主题不会顺带换上同一插件的背景。",
		href: "https://centfox.aicentos.com/docs/themes/overview/",
		external: true,
		linkLabel: "看主题文档",
		icon: Palette,
	},
	{
		title: "自动化预检",
		desc: "定时任务先跑条件检查，不满足就跳过本次，跳过原因写进执行历史可查；「立即运行」增加二次确认，不再误触就跑。",
		href: "https://centfox.aicentos.com/docs/product/automation/",
		external: true,
		linkLabel: "看自动化文档",
		icon: ListChecks,
	},
	{
		title: "Goal 目标模式",
		desc: "给会话定一个目标，Agent 自主推进到完成；点目标状态打开完整目标、统计与操作，长目标收尾保住提示词缓存，更快也更省。",
		href: "https://centfox.aicentos.com/docs/product/goal/",
		external: true,
		linkLabel: "看 Goal 文档",
		icon: Target,
	},
	{
		title: "更新中心",
		desc: "客户端与官方插件的更新汇总在一处，侧栏角标显示待更新总数；点角标或到「设置 → 关于」，就能更新插件或查看客户端更新。",
		href: "https://centfox.aicentos.com/docs/product/update-center/",
		external: true,
		linkLabel: "看更新中心文档",
		icon: RefreshCw,
	},
	{
		title: "首启向导：一键导入 Key",
		desc: "首次启动在应用内登录 Aicentos、按推荐分组建 Key 并一键导入、选默认模型、发出首条消息；每一步都可跳过，也可勾选不再显示。",
		href: "https://centfox.aicentos.com/docs/getting-started/first-run/",
		external: true,
		linkLabel: "看首启向导文档",
		icon: KeyRound,
	},
	{
		title: "视频生成插件",
		desc: "视频生成是独立的内置插件：按描述调用已配置的视频服务生成片段，在对话内预览、继续编辑出新版本，生视频历史集中管理。",
		href: "https://centfox.aicentos.com/docs/product/abilities/",
		external: true,
		linkLabel: "看能力管理文档",
		icon: Clapperboard,
	},
	{
		title: "Magpie 接入",
		desc: "magpie-centfox 把 Magpie 的模型、MCP 服务器与 Skills 接入 Centfox。插件尚未发布到 npm，接入状态与引导在设置里查看。",
		href: "https://centfox.aicentos.com/docs/product/magpie/",
		external: true,
		linkLabel: "看 Magpie 文档",
		icon: Puzzle,
	},
];

function WhatsNewCard({ item, index }: { item: WhatsNewItem; index: number }) {
	const t = useTr();
	const IconComponent = item.icon;
	const body = (
		<>
			<span className="whats-new-card__top">
				<span className="whats-new-card__ico" aria-hidden="true">
					<IconComponent size={16} strokeWidth={1.6} />
				</span>
			</span>
			<h3 className="whats-new-card__title">{t(item.title)}</h3>
			<p className="whats-new-card__desc">{t(item.desc)}</p>
			<span className="whats-new-card__link">
				{t(item.linkLabel)}
				<Icon.Arrow size={13} />
			</span>
		</>
	);
	return (
		<li className="whats-new-card reveal" style={{ "--i": index } as CSSProperties}>
			{item.external ? (
				<ExternalLink href={item.href} className="whats-new-card__hit">
					{body}
				</ExternalLink>
			) : (
				<Link to={item.href} className="whats-new-card__hit">
					{body}
				</Link>
			)}
		</li>
	);
}

export function WhatsNew() {
	const t = useTr();
	return (
		<section className="band band--tight" data-section="whats-new">
			<div className="wrap">
				<div className="section-head reveal">
					<p className="eyebrow">{t("最近更新")}</p>
					<h2 className="display display--md">{t("最近几个版本，多了这些本事。")}</h2>
					<p className="lede">
						{t("近几个版本的新特性集中在这里，每张卡片都能点进专题页或文档看细节。构建目前未签名，首次打开的提示在下载页有说明。")}
					</p>
				</div>
				<ul className="whats-new-grid">
					{ITEMS.map((item, index) => (
						<WhatsNewCard key={item.title} item={item} index={index} />
					))}
				</ul>
				<p className="whats-new-foot reveal">
					<Link to="/compare" className="link-arrow">
						{t("和 Cursor / Claude Code / Codex 横向比一比")}
						<span>
							<Icon.Arrow size={14} />
						</span>
					</Link>
				</p>
			</div>
		</section>
	);
}
