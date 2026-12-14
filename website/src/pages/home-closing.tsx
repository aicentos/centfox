import { Icon, Link, ExternalLink } from "../app/ui";
import { useTr } from "../app/i18n";
import { SiteFooter } from "../app/layout";
import "./home-closing.css";

/* 首页收尾区块：自我介绍、下载入口、五张角色拼贴与压在插图上的页脚。
 * 数据、组件与专属样式（home-closing.css）放在一起，单独修改不必翻 home.tsx；
 * 与关于页共享的 close-band 基础、scene/stage 舞台与页脚基础仍在全局 style.css。 */

const COLLAGE = [
	{ src: "/mascot/laptop.webp", slot: "a" },
	{ src: "/mascot/headphones.webp", slot: "b" },
	{ src: "/mascot/tea.webp", slot: "c" },
	{ src: "/mascot/dumbbell.webp", slot: "d" },
	{ src: "/mascot/sleep.webp", slot: "e" },
];

/* ---------- 收尾 ---------- */

export function Closing() {
	const t = useTr();
	return (
		<section className="close-band close-band--art stage" data-section="closing">
			<div className="scene scene--fade-top" aria-hidden="true" />
			<div className="wrap close-band__inner close-band__inner--split stage__content">
				<div className="close-copy reveal">
					<h2 className="display display--md">{t("你好，我叫小狐狸。")}</h2>
					<p className="lede">
						{t("下次打开项目时，试着问我「这周改了什么？」我可以把零散的改动整理成一份周报。")}
					</p>
					<div className="close-actions">
						<Link to="/download" className="btn btn--solid btn--lg">
							<Icon.Download />
							<span>{t("下载客户端")}</span>
						</Link>
						<ExternalLink href="https://centfox.aicentos.com/docs" className="link-arrow">
							{t("阅读使用指南")}
							<span>
								<Icon.Arrow size={14} />
							</span>
						</ExternalLink>
					</div>
				</div>

				<ul className="collage" aria-hidden="true">
					{COLLAGE.map((frame) => (
						<li className={`collage__frame collage__frame--${frame.slot}`} key={frame.slot}>
							<img src={frame.src} width="520" height="520" alt="" decoding="async" />
						</li>
					))}
				</ul>
			</div>

			<SiteFooter />
		</section>
	);
}
