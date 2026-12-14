import { useState } from "react";
import { ChartNoAxesCombined, CircleCheck, FileText, GitBranch, FolderOpen, PanelLeft, PanelRight, FileCheck2 } from "lucide-react";
import { useLang } from "../app/lang";

export function WorkPreview() {
	const { lang } = useLang();
	const zh = lang === "zh";
	const [active, setActive] = useState(0);
	const examples = [
		{
			icon: ChartNoAxesCombined,
			name: zh ? "分析数据" : "Analyze data",
			prompt: zh ? "对比两个季度的订单，找出增长最快的渠道。" : "Compare orders by quarter. Which channel grew fastest?",
			steps: zh ? ["读取 orders.csv", "按渠道汇总两个季度的订单", "生成趋势图"] : ["Read orders.csv", "Group orders by channel and quarter", "Plot the trend"],
			file: "orders.html",
			result: <>
				<h3>{zh ? "自然搜索" : "Organic search"} <strong>+32%</strong></h3>
				<p>{zh ? "季度订单从 1,250 单增至 1,650 单，增幅居首。" : "Orders rose from 1,250 to 1,650, the fastest growth across channels."}</p>
				<img className="appshot__img appshot__img--dark" src="/app/app-dark.webp" width="920" height="360" alt={zh ? "自然搜索订单走势" : "Organic search order trend"} />
				<img className="appshot__img appshot__img--light" src="/app/app-light.webp" width="920" height="360" alt={zh ? "自然搜索订单走势" : "Organic search order trend"} />
				<div className="chart-labels">
					{["Jan", "Feb", "Mar", "Apr", "May", "Jun"].map((month, index) => (
						<span key={month}>{zh ? `${index + 1}月` : month}</span>
					))}
				</div>
			</>,
		},
		{
			icon: FileText,
			name: zh ? "整理纪要" : "Summarize",
			prompt: zh ? "把今天的会议记录整理成一份发布清单，标出负责人。" : "Turn today's meeting notes into a launch checklist with owners.",
			steps: zh ? ["查找当天的会议记录", "提取负责人和截止日期", "写入 launch.md"] : ["Find today's notes", "Identify owners and deadlines", "Write launch.md"],
			file: "launch.md",
			result: <>
				<h3>{zh ? "发布清单" : "Launch checklist"}</h3>
				<p>{zh ? "周三 · 林洋核对安装包签名" : "Wed · Lin checks installer signatures"}</p>
				<p>{zh ? "周四 · 小周更新快速入门文档" : "Thu · Zhou updates the quick start"}</p>
				<p>{zh ? "周五 · Alex 验证下载链接" : "Fri · Alex verifies download links"}</p>
			</>,
		},
		{
			icon: GitBranch,
			name: zh ? "修改代码" : "Edit code",
			prompt: zh ? "修复购物车数量为 0 时仍显示 1 的问题。" : "Fix the cart showing one item when the quantity is zero.",
			steps: zh ? ["定位数量默认值", "保留数量为 0 的情况", "运行购物车测试"] : ["Locate the fallback", "Preserve zero quantities", "Run cart tests"],
			file: "cart.ts",
			result: <>
				<h3>{zh ? "变更预览" : "Review changes"}</h3>
				<pre><del>- const count = qty || 1</del>{"\n"}<ins>+ const count = qty ?? 1</ins></pre>
				<p>{zh ? "仅在数量缺失时使用默认值。" : "Only missing values fall back to one."}</p>
			</>,
		},
	];
	const selected = examples[active];
	return (
		<section className="appshot__frame" aria-label={zh ? "交互示例" : "Interactive example"}>
			<div className="preview-bar">
				<PanelLeft size={16} aria-hidden="true" />
				<span><FolderOpen size={15} /> Centfox <b>/</b> <em>{selected.name}</em></span>
				<small>{zh ? "交互示例" : "Interactive example"}</small>
				<PanelRight size={16} aria-hidden="true" />
			</div>
			<div className="preview-body">
				<div className="preview-options" role="group" aria-label={zh ? "选择示例" : "Choose an example"}>
					<small>{zh ? "选择任务" : "Choose a task"}</small>
					{examples.map(({ name, icon: Symbol }, index) => (
						<button type="button" key={name} aria-pressed={active === index} onClick={() => setActive(index)}>
							<Symbol size={17} />{name}
						</button>
					))}
					<img src="/mascot/hero.webp" width="1500" height="1158" alt="" />
				</div>
				<div className="preview-task">
					<p>{selected.prompt}</p>
					<header><img src="/banner-rounded.png" alt="" width="22" height="22" />Centfox</header>
					{selected.steps.map((step) => <div key={step}><CircleCheck size={15} />{step}</div>)}
					<aside><FileCheck2 size={16} />{selected.file}</aside>
				</div>
				<div className="preview-output" aria-live="polite">
					<small><FileText size={15} /> {selected.file}</small>
					{selected.result}
				</div>
			</div>
		</section>
	);
}
