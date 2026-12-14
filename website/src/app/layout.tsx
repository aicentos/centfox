import { useEffect, useRef, useState } from "react";
import { type RoutePath, useRoutePath } from "./router";
import { useTheme } from "./theme";
import { useLang } from "./lang";
import { ExternalLink, Icon, Link, useReveal } from "./ui";

type NavItem = {
	path: RoutePath;
	label: { zh: string; en: string };
	icon: "grid" | "spark" | "download" | "info";
};

const NAV_ITEMS: NavItem[] = [
	{ path: "/", label: { zh: "产品", en: "Product" }, icon: "grid" },
	{ path: "/features", label: { zh: "功能", en: "Features" }, icon: "spark" },
	{ path: "/download", label: { zh: "下载", en: "Download" }, icon: "download" },
	{ path: "/about", label: { zh: "关于", en: "About" }, icon: "info" },
];

const NAV_ICONS = {
	grid: (
		<>
			<rect x="3" y="3" width="7" height="7" rx="1.6" />
			<rect x="14" y="3" width="7" height="7" rx="1.6" />
			<rect x="3" y="14" width="7" height="7" rx="1.6" />
			<rect x="14" y="14" width="7" height="7" rx="1.6" />
		</>
	),
	spark: (
		<>
			<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />
			<path d="m18.5 16 .9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9Z" />
		</>
	),
	download: (
		<>
			<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
			<path d="m7 10 5 5 5-5" />
			<path d="M12 15V3" />
		</>
	),
	info: (
		<>
			<circle cx="12" cy="12" r="9" />
			<path d="M12 11v5" />
			<path d="M12 8h.01" />
		</>
	),
};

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
							ariaCurrent={path === item.path}
							onClick={() => setOpen(false)}
						>
							<svg
								aria-hidden="true"
								width="14"
								height="14"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.7"
								strokeLinecap="round"
								strokeLinejoin="round"
							>
								{NAV_ICONS[item.icon]}
							</svg>
							<span>{lang === "zh" ? item.label.zh : item.label.en}</span>
						</Link>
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
						className={theme === "dark" ? "nav__theme is-dark" : "nav__theme is-light"}
						type="button"
						aria-pressed={theme === "dark"}
						aria-label={theme === "dark" ? (lang === "zh" ? "切换到浅色模式" : "Switch to light mode") : lang === "zh" ? "切换到深色模式" : "Switch to dark mode"}
						onClick={toggle}
					>
						<svg
							aria-hidden="true"
							width="15"
							height="15"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.6"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
						</svg>
					</button>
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
								? "本地优先的 AI Agent 工作台——模型与密钥自配，数据留在本机。"
								: "A local-first AI agent workbench. Bring your own models and keys; your data stays on your machine."}
						</p>
						<ul className="footer__social" aria-label={zh ? "项目入口" : "Project links"}>
							<li>
								<a href="mailto:hello@centfox.aicentos.com" aria-label={zh ? "邮件联系" : "Email us"}>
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
									<Link to="/">{zh ? "产品" : "Product"}</Link>
								</li>
								<li>
									<Link to="/features">{zh ? "功能" : "Features"}</Link>
								</li>
								<li>
									<Link to="/download">{zh ? "下载" : "Download"}</Link>
								</li>
							</ul>
						</div>
						<div className="footer__link-group">
							<p className="footer__link-heading">{zh ? "资源" : "Resources"}</p>
							<ul>
								<li>
									<ExternalLink href="https://centfox.aicentos.com/docs">{zh ? "文档" : "Docs"}</ExternalLink>
								</li>
							</ul>
						</div>
						<div className="footer__link-group">
							<p className="footer__link-heading">{zh ? "关于" : "About"}</p>
							<ul>
								<li>
									<Link to="/about">{zh ? "关于 Centfox" : "About Centfox"}</Link>
								</li>
							</ul>
						</div>
					</nav>

				</div>

				<div className="footer__bottom">
					<p>© {year} Centfox · Aicentos</p>
					<p>{zh ? "一切跑在你自己的机器上。" : "Everything runs on your own machine."}</p>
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
			{path !== "/" && <SiteFooter />}
		</>
	);
}
