import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

import { Layout } from "./app/layout";
import { marketDetailFromPath, versionFromPath } from "./app/pages";
import type { MarketSectionId } from "./lib/marketplace-data";
import { useDocumentMeta, useRoutePath } from "./app/router";
import { initTheme } from "./app/theme";
import { initLang } from "./app/lang";
import { AboutPage } from "./pages/about";
import { DownloadPage } from "./pages/download";
import { FeaturesPage } from "./pages/features";
import { HomePage } from "./pages/home";
import { MarketplacePage } from "./pages/marketplace";
import { MarketplaceDetailPage } from "./pages/marketplace-detail";
import { PricingPage } from "./pages/pricing";
import { TopicPage, type TopicPath } from "./pages/topics";
import { VersionPage } from "./pages/version";

function App() {
	const path = useRoutePath();
	useDocumentMeta(path);

	// key 跟着路由走：切页时 React 重建整棵子树，入场动画才会重新播放
	const page = (
		<div className="main-enter" key={path}>
			{marketDetailFromPath(path) ? (
				<MarketplaceDetailPage
					section={marketDetailFromPath(path)?.section as MarketSectionId}
					id={marketDetailFromPath(path)?.id ?? ""}
				/>
			) : versionFromPath(path) ? (
				<VersionPage version={versionFromPath(path) ?? ""} />
			) : path === "/features" ? (
				<FeaturesPage />
			) : path === "/marketplace" ? (
				<MarketplacePage />
			) : path === "/pricing" ? (
				<PricingPage />
			) : path === "/download" ? (
				<DownloadPage />
			) : path === "/about" ? (
				<AboutPage />
			) : path === "/compare" || path === "/session-migration" || path === "/worktree" || path === "/remote-control" ? (
				<TopicPage path={path as TopicPath} />
			) : (
				<HomePage />
			)}
		</div>
	);

	return <Layout>{page}</Layout>;
}

initTheme();
initLang();

const container = document.getElementById("root");
if (!container) throw new Error("#root is missing from index.html");
createRoot(container).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
