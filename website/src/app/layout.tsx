import { ArrowUpRight, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type RoutePath, useRoutePath } from "./router";
import { useTheme } from "./theme";
import { useLang } from "./lang";
import { ExternalLink, Icon, Link, useReveal } from "./ui";

type NavItem = {
	path: RoutePath;
	label: { zh: string; en: string };
};

const NAV_ITEMS: NavItem[] = [
	{ path: "/", label: { zh: "产品", en: "Product" } },
	{ path: "/features", label: { zh: "功能", en: "Features" } },
	{ path: "/marketplace", label: { zh: "能力市场", en: "Marketplace" } },
	{ path: "/pricing", label: { zh: "定价与边界", en: "Pricing" } },
	{ path: "/download", label: { zh: "下载", en: "Download" } },
	{ path: "/about", label: { zh: "关于", en: "About" } },
];

/** 产品矩阵外链：header 只放最常用的两个，完整清单在 footer 分组。 */
const NAV_EXTERNAL: { href: string; label: { zh: string; en: string } }[] = [
	{ href: "https://centfox.aicentos.com/docs", label: { zh: "文档", en: "Docs" } },
	{ href: "https://app.centfox.aicentos.com", label: { zh: "Web 版", en: "Web app" } },
	{ href: "https://github.com/aicentos/centfox", label: { zh: "GitHub", en: "GitHub" } },
];

export function SiteHeader() {
	const { theme, toggle } = useTheme();
	const { lang, toggle: toggleLang } = useLang();
	const path = useRoutePath();
	const toggleRef = useRef<HTMLButtonElement | null>(null);
	const [open, setOpen] = useState(false);

	useEffect(() => {
		const onScroll = () => {
			const nav = document.querySelector(".nav");
			nav?.classList.toggle("is-scrolled", window.scrollY > 8);
		};
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	}, []);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || !open) return;
			setOpen(false);
			toggleRef.current?.focus();
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [open, setOpen]);

	return (
		<header className={open ? "nav open" : "nav"}>
			<div className="nav__inner">
				<Link to="/" className="nav__brand" ariaLabel={lang === "zh" ? "Centfox 首页" : "Centfox home"}>
					<img className="nav__mark" src="/banner-rounded.png" width="26" height="26" alt="" />
					<span className="nav__name">Centfox</span>
				</Link>

				<nav className="nav__pill" id="navLinks" aria-label={lang === "zh" ? "主导航" : "Main navigation"}>
					{NAV_ITEMS.map((item) => (
						<Link
							key={item.path}
							to={item.path}
							className="nav__link"
							ariaCurrent={path === item.path || (item.path === "/download" && path.startsWith("/download/")) ||
									(item.path === "/marketplace" && path.startsWith("/marketplace/"))}
							onClick={() => setOpen(false)}
						>
							<span>{lang === "zh" ? item.label.zh : item.label.en}</span>
						</Link>
					))}
					{NAV_EXTERNAL.map((item) => (
						<a
							key={item.href}
							className="nav__link"
							href={item.href}
							target="_blank"
							rel="noopener noreferrer"
							onClick={() => setOpen(false)}
						>
							<span>{lang === "zh" ? item.label.zh : item.label.en}</span>
							<ArrowUpRight size={13} aria-hidden="true" />
						</a>
					))}
				</nav>

				<div className="nav__actions">
					<button
						className="nav__lang"
						type="button"
						aria-label={lang === "zh" ? "切换语言 / Switch language" : "Switch language / 切换语言"}
						title={lang === "zh" ? "EN" : "中文"}
						onClick={toggleLang}
					>
						{/* 纯图标：地球。当前语言靠 title / aria-label 说明，不再用「中 / EN」文字占位 */}
						<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
							<circle cx="12" cy="12" r="9" />
							<path d="M3 12h18" />
							<path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" />
						</svg>
					</button>
					<button
						className="nav__theme"
						type="button"
						aria-pressed={theme === "dark"}
						aria-label={theme === "dark" ? (lang === "zh" ? "切换到浅色模式" : "Switch to light mode") : lang === "zh" ? "切换到深色模式" : "Switch to dark mode"}
						onClick={toggle}
					>
						{/* 图标表示「点它切到什么」，与 aria-label 同口径：
						    深色时显示太阳（切浅色），浅色时显示月亮（切深色）。
						    key 随主题换，触发 CSS 的旋转淡入。 */}
						{theme === "dark" ? (
							<Sun key="sun" className="nav__theme-icon" size={15} strokeWidth={1.6} aria-hidden="true" />
						) : (
							<Moon key="moon" className="nav__theme-icon" size={15} strokeWidth={1.6} aria-hidden="true" />
						)}
					</button>
					<Link to="/download" className="nav-install" onClick={() => setOpen(false)}>
						{lang === "zh" ? "下载客户端" : "Get Centfox"}
					</Link>
					<button
						className="nav__toggle"
						ref={toggleRef}
						type="button"
						aria-expanded={open}
						aria-label={open ? (lang === "zh" ? "关闭菜单" : "Close menu") : lang === "zh" ? "打开菜单" : "Open menu"}
						aria-controls="navLinks"
						onClick={() => setOpen(!open)}
					>
						<span />
						<span />
					</button>
				</div>
			</div>
		</header>
	);
}

export function SiteFooter() {
	const year = new Date().getFullYear();
	const { lang } = useLang();
	const zh = lang === "zh";

	return (
		<footer className="footer">
			<div className="wrap">
				<div className="footer__grid">
					<div className="footer__brand-col">
						<Link to="/" className="footer__brand">
							<img src="/banner-rounded.png" width="26" height="26" alt="" />
							<span>Centfox</span>
						</Link>
						<p className="footer__brand-desc">
							{zh
								? "Aicentos 的桌面 Agent：编码与内容创作全在桌面跑完。工作区保存在本机。"
								: "The Aicentos desktop agent: coding and content creation, run on your desktop. Workspace files stay local."}
						</p>
						<ul className="footer__social" aria-label={zh ? "项目入口" : "Project links"}>
							<li>
								<a href="mailto:aicentos.ai@gmail.com" aria-label={zh ? "邮件联系" : "Email us"}>
									<Icon.Mail />
								</a>
							</li>
						</ul>
					</div>

					<nav className="footer__links" aria-label={zh ? "页脚导航" : "Footer navigation"}>
						<div className="footer__link-group">
							<p className="footer__link-heading">{zh ? "产品" : "Product"}</p>
							<ul>
								<li>
									<Link to="/">{zh ? "首页" : "Home"}</Link>
								</li>
								<li>
									<Link to="/features">{zh ? "功能" : "Features"}</Link>
								</li>
								<li>
									<Link to="/marketplace">{zh ? "能力市场" : "Marketplace"}</Link>
								</li>
								<li>
									<Link to="/pricing">{zh ? "定价与边界" : "Pricing & boundaries"}</Link>
								</li>
								<li>
									<Link to="/download">{zh ? "下载" : "Download"}</Link>
								</li>
								<li>
									<ExternalLink href="https://app.centfox.aicentos.com">
										{zh ? "Web 版" : "Web app"}
									</ExternalLink>
								</li>
							</ul>
						</div>
						<div className="footer__link-group">
							<p className="footer__link-heading">{zh ? "专题" : "Topics"}</p>
							<ul>
								<li>
									<Link to="/compare">{zh ? "与 Cursor / Claude Code 对比" : "vs Cursor / Claude Code"}</Link>
								</li>
								<li>
									<Link to="/session-migration">{zh ? "会话迁移" : "Session migration"}</Link>
								</li>
								<li>
									<Link to="/worktree">{zh ? "Git Worktree 隔离" : "Git worktree isolation"}</Link>
								</li>
								<li>
									<Link to="/remote-control">{zh ? "Web 远程控制" : "Web remote control"}</Link>
								</li>
							</ul>
						</div>
						<div className="footer__link-group">
							<p className="footer__link-heading">{zh ? "资源" : "Resources"}</p>
							<ul>
								<li>
									<ExternalLink href="https://centfox.aicentos.com/docs">{zh ? "文档" : "Docs"}</ExternalLink>
								</li>
								<li>
									<ExternalLink href="https://github.com/aicentos/centfox/releases">
										{zh ? "更新日志" : "Changelog"}
									</ExternalLink>
								</li>
								<li>
									<a href="/changelog/rss.xml">RSS</a>
								</li>
								<li>
									<a href="/llms.txt">llms.txt</a>
								</li>
							</ul>
						</div>
						<div className="footer__link-group">
							<p className="footer__link-heading">{zh ? "生态" : "Ecosystem"}</p>
							<ul>
								<li>
									<ExternalLink href="https://aicentos.com">
										{zh ? "Aicentos 中转站" : "Aicentos relay"}
									</ExternalLink>
								</li>
								<li>
									<ExternalLink href="https://github.com/aicentos/centfox">GitHub</ExternalLink>
								</li>
								<li>
									<Link to="/about">{zh ? "关于 Centfox" : "About Centfox"}</Link>
								</li>
							</ul>
						</div>
					</nav>

				</div>

				<div className="footer__bottom">
					<p>© {year} Centfox · Aicentos</p>
					<p>{zh ? "从文件整理到命令执行，一切跑在你自己的机器上。" : "File operations and commands run locally."}</p>
				</div>
			</div>
		</footer>
	);
}

/** 页面骨架：导航 + 主内容 + 页脚，滚动显现也在这里统一挂载。
 *
 * 首页的页脚由收尾段自己渲染（它在页面内部压住插图，和正文同一套滚动布局），
 * 其余页面沿用这里统一挂载的页脚。
 */
/** 全站下载 CTA：除首页（收尾段自带）与下载页外，每页页脚前常驻一条。 */
function DownloadCta() {
	const { lang } = useLang();
	const zh = lang === "zh";
	return (
		<section className="site-cta">
			<div className="wrap site-cta__inner">
				<div>
					<h2 className="site-cta__title">
						{zh ? "编码与内容创作全在桌面跑完。" : "Coding and content creation, run on your desktop."}
					</h2>
					<p className="site-cta__sub">
						{zh
							? "客户端免费、免账号、遥测硬关。macOS、Windows、Linux 都能装。"
							: "Free client, no account, telemetry hard-off. macOS, Windows and Linux."}
					</p>
				</div>
				<div className="site-cta__actions">
					<Link to="/download" className="btn btn--solid btn--lg">
						<Icon.Download />
						<span>{zh ? "下载客户端" : "Download"}</span>
					</Link>
					<Link to="/pricing" className="link-arrow">
						{zh ? "定价与边界" : "Pricing & boundaries"}
						<span>
							<Icon.Arrow size={14} />
						</span>
					</Link>
				</div>
			</div>
		</section>
	);
}

export function Layout({ children }: { children: React.ReactNode }) {
	const path = useRoutePath();
	const { lang } = useLang();
	useReveal(path);
	return (
		<>
			<a className="skip" href="#main">
				{lang === "zh" ? "跳到主要内容" : "Skip to main content"}
			</a>
			<SiteHeader />
			<main id="main">{children}</main>
			{path !== "/" && !path.startsWith("/download") && <DownloadCta />}
			{path !== "/" && <SiteFooter />}
		</>
	);
}
