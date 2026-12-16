import { useEffect, useState } from "react";

import { useLang } from "../app/lang";
import { Icon } from "../app/ui";
import {
	githubReleaseAssets,
	parseReleaseNotes,
	RELEASES_PAGE_URL,
	type ReleaseInfo,
} from "../lib/release-info";
import { assetLabel, formatAssetSize, groupAssets, installerAssets, sectionTone } from "./download";

interface ReleasePageData {
	version: string;
	body: string;
	date?: string;
}

function isReleasePageData(value: unknown): value is ReleasePageData {
	if (typeof value !== "object" || value === null) return false;
	const record = value as Record<string, unknown>;
	return typeof record.version === "string" && typeof record.body === "string";
}

/**
 * 每版本独立页 /download/<version>/：构建时已生成带完整正文的静态 HTML
 * 给爬虫与无 JS 环境；React 挂载后读同批生成的 releases.json 渲染同一内容。
 */
export function VersionPage({ version }: { version: string }) {
	const { lang } = useLang();
	const zh = lang === "zh";
	const [releases, setReleases] = useState<ReleasePageData[] | undefined>(undefined);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		fetch("/download/releases.json", { signal: controller.signal })
			.then(async (response) => {
				if (!response.ok) throw new Error(`releases.json ${response.status}`);
				const data: unknown = await response.json();
				if (!Array.isArray(data)) throw new Error("releases.json shape");
				if (!controller.signal.aborted) setReleases(data.filter(isReleasePageData));
			})
			.catch(() => {
				if (!controller.signal.aborted) setFailed(true);
			});
		return () => controller.abort();
	}, []);

	const index = releases?.findIndex((entry) => entry.version === version) ?? -1;
	const entry = index >= 0 ? releases?.[index] : undefined;
	const newer = index > 0 ? releases?.[index - 1] : undefined;
	const older = index >= 0 ? releases?.[index + 1] : undefined;
	const notes = entry ? parseReleaseNotes(entry.body, lang) : [];
	const release: ReleaseInfo = {
		version,
		tag: `v${version}`,
		name: `Centfox v${version}`,
		htmlUrl: `${RELEASES_PAGE_URL}/tag/v${version}`,
		assets: githubReleaseAssets(version),
	};
	const assets = installerAssets(release);
	const published = entry?.date
		? new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", { dateStyle: "long" }).format(
				new Date(entry.date + "T00:00:00Z"),
			)
		: undefined;

	return (
		<section className="band dl-version">
			<div className="wrap">
				<p className="dl-version__crumb">
					<a href="/download">{zh ? "← 全部版本" : "← All versions"}</a>
				</p>
				<header className="dl-version__head">
					<p className="fox-label">
						Centfox <span>/</span> {zh ? "版本" : "Release"}
					</p>
					<h1 className="dl-version__title">v{version}</h1>
					{published ? <p className="dl-version__date">{published}</p> : null}
				</header>

				{releases === undefined && !failed ? (
					<p className="dl-history__empty">{zh ? "正在加载更新内容…" : "Loading release notes…"}</p>
				) : entry ? (
					<div className="dl-version__grid">
						<div className="dl-version__notes">
							<h2 className="dl-release__block-title">{zh ? "这一版更新了什么" : "What's in this release"}</h2>
							{notes.map((section) => (
								<div className="dl-notes__section" key={section.title || "notes"}>
									{section.title ? (
										<span className={`dl-notes__tag ${sectionTone(section.title)}`}>{section.title}</span>
									) : null}
									<ul className="dl-notes__list">
										{section.items.map((item, itemIndex) => (
											<li key={itemIndex}>
												{item.lead ? <strong>{item.lead}</strong> : null}
												{item.lead ? " " : null}
												{item.text}
											</li>
										))}
									</ul>
								</div>
							))}
						</div>
						<aside className="dl-version__downloads">
							<h2 className="dl-release__block-title">{zh ? "下载安装包" : "Download installers"}</h2>
							{groupAssets(assets).map((group) => (
								<div className="dl-dl-group" key={group.platform}>
									<p className="dl-dl-group__platform">{group.platform}</p>
									<ul className="dl-dl-group__list">
										{group.assets.map((asset) => {
											const size = formatAssetSize(asset.size);
											const format = assetLabel(asset).split(" · ").slice(1).join(" · ") || asset.name;
											return (
												<li key={asset.name}>
													<a
														className="dl-dl-btn"
														href={asset.url}
														target="_blank"
														rel="noopener noreferrer"
														title={asset.name}
													>
														<Icon.Download size={13} />
														<span className="dl-dl-btn__format">{format}</span>
														{size ? <span className="dl-dl-btn__size">{size}</span> : null}
													</a>
												</li>
											);
										})}
									</ul>
								</div>
							))}
							<p className="dl-version__github">
								<a href={release.htmlUrl} target="_blank" rel="noopener noreferrer">
									{zh ? "在 GitHub 查看这一版" : "View this release on GitHub"}
								</a>
							</p>
						</aside>
					</div>
				) : (
					<p className="dl-history__empty">
						{zh ? "没有找到这个版本。" : "This release was not found. "}
						<a href="/download">{zh ? "回到下载页" : "Back to downloads"}</a>
						{zh ? "，" : " or "}
						<a href={RELEASES_PAGE_URL} target="_blank" rel="noopener noreferrer">
							{zh ? "或在 GitHub 查看全部版本" : "see all releases on GitHub"}
						</a>
						{zh ? "。" : "."}
					</p>
				)}

				<nav className="dl-version__nav" aria-label={zh ? "版本导航" : "Release navigation"}>
					{older ? (
						<a className="dl-version__nav-link" href={`/download/${older.version}/`}>
							<span>{zh ? "上一版" : "Previous"}</span>
							<strong>v{older.version}</strong>
						</a>
					) : (
						<span />
					)}
					{newer ? (
						<a className="dl-version__nav-link is-next" href={`/download/${newer.version}/`}>
							<span>{zh ? "下一版" : "Next"}</span>
							<strong>v{newer.version}</strong>
						</a>
					) : (
						<span />
					)}
				</nav>
			</div>
		</section>
	);
}
