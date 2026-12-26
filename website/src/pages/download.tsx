import { useEffect, useState } from "react";

import {
	DESKTOP_DOWNLOAD_BASE,
	resolveDetectedPlatformLabel,
	resolveDownloadTarget,
	resolveUnsignedInstallHint,
	type DownloadTarget,
} from "../lib/download-target";
import { resolveMobileInstall, resolveMobilePlatform } from "../lib/mobile-install";
import {
	fallbackReleases,
	fetchLatestRelease,
	fetchReleaseHistoryResult,
	parseReleaseNotes,
	releaseDate,
	RELEASES_PAGE_URL,
	versionHasIntelBuild,
	type ReleaseAsset,
	type ReleaseInfo,
} from "../lib/release-info";
import { Icon } from "../app/ui";
import { type LocalizedText, useLang } from "../app/lang";

// 构建时版本只作首屏与离线回退；页面打开后以 GitHub Releases 最新版为准实时同步。
export const DOWNLOAD_VERSION = "0.1.22";

/** GitHub 主源命中时用资产直链下载；资产缺失才按更新源文件名拼链接。 */
function assetHref(assets: readonly ReleaseAsset[], fileName: string): string {
	return assets.find((asset) => asset.name === fileName)?.url ?? `${DESKTOP_DOWNLOAD_BASE}/${fileName}`;
}

/** 产物标签里只有「平台 / 架构 / 格式」这类专有名词，中英一致，只有少数带说明的才需要译。
 *  「为你推荐」只标 UA 识别出的那一个产物，不再给每个平台各标一个写死的推荐。 */
export function buildOthers(
	version: string,
	assets: readonly ReleaseAsset[],
	recommendedFile?: string,
): { label: LocalizedText; href: string; file: string; rec: boolean }[] {
	const items: { label: LocalizedText; file: string }[] = [
		{ label: { zh: "macOS Apple Silicon · DMG", en: "macOS Apple Silicon · DMG" }, file: `Centfox-${version}-arm64.dmg` },
		{ label: { zh: "macOS Apple Silicon · ZIP", en: "macOS Apple Silicon · ZIP" }, file: `Centfox-${version}-arm64-mac.zip` },
		{ label: { zh: "macOS Intel · DMG", en: "macOS Intel · DMG" }, file: `Centfox-${version}.dmg` },
		{ label: { zh: "macOS Intel · ZIP", en: "macOS Intel · ZIP" }, file: `Centfox-${version}-mac.zip` },
		{ label: { zh: "Windows x64 · Inno Setup", en: "Windows x64 · Inno Setup" }, file: `Centfox-${version}-win-x64.exe` },
		{ label: { zh: "Windows x64 · MSI", en: "Windows x64 · MSI" }, file: `Centfox-${version}-win-x64.msi` },
		{ label: { zh: "Windows x64 · ZIP", en: "Windows x64 · ZIP" }, file: `Centfox-${version}-win-x64.zip` },
		{ label: { zh: "Linux x64 · AppImage", en: "Linux x64 · AppImage" }, file: `Centfox-${version}.AppImage` },
		{ label: { zh: "Linux x64 · DEB", en: "Linux x64 · DEB" }, file: `centfox_${version}_amd64.deb` },
		{ label: { zh: "Linux x64 · RPM", en: "Linux x64 · RPM" }, file: `centfox-${version}.x86_64.rpm` },
	];
	// 只列真存在的包：拿到 GitHub 资产清单时以清单为准（缺哪个就不列哪个，
	// 不拼可能 404 的更新源链接）；清单还没回来时 Intel 按版本界限判断，
	// v0.1.18 起默认不打 x64，先不挂入口，清单回来再校正。
	const known = assets.length > 0;
	return items
		.filter((item) => {
			if (known) return assets.some((asset) => asset.name === item.file);
			const isIntel = item.file === `Centfox-${version}.dmg` || item.file === `Centfox-${version}-mac.zip`;
			return !isIntel || versionHasIntelBuild(version);
		})
		.map((item) => ({
			...item,
			href: assetHref(assets, item.file),
			rec: item.file === recommendedFile,
		}));
}

/** 当前版本是否真有 Intel 包：资产清单为准，未知时按版本界限。 */
export function intelBuildAvailable(version: string, assets: readonly ReleaseAsset[]): boolean {
	if (assets.length > 0) return assets.some((asset) => asset.name === `Centfox-${version}.dmg`);
	return versionHasIntelBuild(version);
}

type UserAgentData = { getHighEntropyValues?: (hints: readonly string[]) => Promise<{ architecture?: string }> };

function uaData(): UserAgentData | undefined {
	return (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
}

/** 按设备给出推荐产物；Chromium 能报真实架构，拿不到时先按 Apple 芯片落地。 */
function useDownloadTarget(version: string, assets: readonly ReleaseAsset[]): DownloadTarget {
	const userAgent = navigator.userAgent;
	const canReadArch = typeof uaData()?.getHighEntropyValues === "function";
	const [architectureHint, setArchitectureHint] = useState<string | undefined>(undefined);

	useEffect(() => {
		if (!canReadArch) return;
		let alive = true;
		uaData()
			?.getHighEntropyValues?.(["architecture"])
			.then((values) => {
				if (alive) setArchitectureHint(values?.architecture);
			})
			.catch(() => undefined);
		return () => {
			alive = false;
		};
	}, [canReadArch]);

	return resolveDownloadTarget(
		{ userAgent, architectureHint },
		{
			version,
			intelHint: !canReadArch && architectureHint === undefined,
			intelAvailable: intelBuildAvailable(version, assets),
		},
	);
}

function Hero({ version, assets }: { version: string; assets: readonly ReleaseAsset[] }) {
	const { lang } = useLang();
	const zh = lang === "zh";
	const target = useDownloadTarget(version, assets);
	// 页内锚点（手机端、无 Intel 包的 Intel 设备）不对应具体产物文件。
	const anchorTarget = target.href.startsWith("#");
	const recommendedFile = anchorTarget ? undefined : target.href.split("/").at(-1);
	const others = buildOthers(version, assets, recommendedFile);
	const detected = resolveDetectedPlatformLabel(target);
	const unsignedHint = resolveUnsignedInstallHint(target.os);
	// 主按钮同样优先 GitHub 资产直链；页内锚点不替换。
	const primaryHref = anchorTarget ? target.href : assetHref(assets, target.href.split("/").at(-1) ?? "");
	const [othersOpen, setOthersOpen] = useState(false);

	// 下载目标文案随语言切换：lib 里的标签是中文的，英文时在这里覆盖。
	const primaryLabel = zh
		? target.label
		: target.os === "mobile"
			? "See mobile install"
			: target.label;

	return (
		<section className="dl-hero">
			<div className="hero__grid" aria-hidden="true" />
			<div className="page-hero__glow" aria-hidden="true" />
			<div className="wrap dl-hero__inner">
				<div className="installer-art" aria-hidden="true">
					<img src="/banner-rounded.png" width="128" height="128" alt="" />
				</div>
				<p className="fox-label">Centfox <span>/</span> v{version}</p>
				<h1 className="dl-hero__title reveal">{zh ? "下载" : "Download"}</h1>
				<p className="dl-hero__sub reveal">
					{zh
						? "已根据你的设备推荐安装方式。安装后，填入 Aicentos Key 即可开始。"
						: "Here's our recommendation for your device. After installation, enter your Aicentos Key to get started."}
				</p>

				<div className="dl-hero__cta reveal">
					<a className="dl-primary" id="dlPrimary" href={primaryHref} target={anchorTarget ? undefined : "_blank"} rel="noopener noreferrer">
						<Icon.Download size={15} />
						<span id="dlPrimaryText">{primaryLabel}</span>
						<span className="dl-primary__switch" aria-hidden="true">
							<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
								<path d="M3 8h13l-3-3" />
								<path d="M21 16H8l3 3" />
							</svg>
						</span>
					</a>
					<p className="dl__version" id="dlPrimaryVersion">
						{zh ? target.versionLabel : target.os === "mobile"
							? "iOS 26+ · Android APK"
							: target.versionLabel
									.replace("Intel 芯片请选「其他版本」", "For Intel, see Other builds")
									.replace(
										"本版未提供 Intel 包，可在下方历史版本下载",
										"No Intel build in this release — see earlier releases below",
									)}
					</p>
					<p className="dl-detected" id="dlDetected">
						{zh
							? `已识别你的设备：${detected.zh} · 已为你高亮推荐`
							: `Detected: ${detected.en} · recommended build highlighted`}
					</p>
					{unsignedHint ? (
						<div className="dl-unsigned" id="dlUnsignedHint" role="note">
							<p className="dl-unsigned__title">{zh ? unsignedHint.title.zh : unsignedHint.title.en}</p>
							<p className="dl-unsigned__body">{zh ? unsignedHint.body.zh : unsignedHint.body.en}</p>
						</div>
					) : null}

					<button
						className={othersOpen ? "dl__others-toggle is-open" : "dl__others-toggle"}
						id="dlOthersToggle"
						type="button"
						aria-expanded={othersOpen}
						aria-controls="dlOthers"
						onClick={() => setOthersOpen(!othersOpen)}
					>
						{zh ? "其他版本" : "Other builds"}
						<Icon.Chevron className="ico-chevron" />
					</button>
					<div className={othersOpen ? "dl__others is-open" : "dl__others"} id="dlOthers">
						<ul className="dl__others-list">
							{others.map((item) => (
								<li key={item.href}>
									<a
									className={item.rec ? "dl__others-item is-detected" : "dl__others-item"}
									href={item.href}
									target="_blank"
									rel="noopener noreferrer"
									aria-current={item.rec ? "true" : undefined}
								>
										<span>
											{zh ? item.label.zh : item.label.en}
											{item.rec ? <span className="dl-rec">{zh ? "为你推荐" : "For your device"}</span> : null}
										</span>
									</a>
								</li>
							))}
						</ul>
					</div>
				</div>
			</div>
		</section>
	);
}

function Mobile() {
	const { lang } = useLang();
	const zh = lang === "zh";
	const platform = resolveMobilePlatform(navigator.userAgent);
	const ios = resolveMobileInstall("ios");
	const android = resolveMobileInstall(platform === "desktop" ? "desktop" : "android");

	return (
		<section className="band mob-band" id="dlMobile">
			<div className="wrap">
				<header className="section-head reveal">
					<p className="eyebrow">{zh ? "手机端" : "Mobile"}</p>
					<h2 className="display display--sm">{zh ? "手机上接着用同一台电脑" : "Pick up on your phone, from the same computer"}</h2>
					<p className="lede">
						{zh
							? "手机与桌面端用同一套配对协议：桌面上点「手机扫码连接」，手机扫码后就能接着看会话、发指令。两端都免费。"
							: "Mobile and desktop share one pairing protocol. Choose “Connect by QR code” on the desktop, scan it with your phone, and pick the session right back up. Both ends are free."}
					</p>
				</header>

				<div className="mob-grid">
					<article className={platform === "ios" ? "mob-card is-detected reveal" : "mob-card reveal"} data-mob="ios">
						<header className="mob-card__head">
							<h3 className="mob-card__title">iPhone / iPad</h3>
							<p className="mob-card__tag">{zh ? "未上架 App Store" : "Not on the App Store"}</p>
						</header>
						<p className="mob-card__desc">
							{zh
								? "下载 IPA，用你自己的 Apple ID 签名安装。不需要开发者账号，也不必把设备交给别人。系统要求 iOS 26 或更高。"
								: "Download the IPA and sign it with your own Apple ID. No developer account, and your device never leaves your hands. Requires iOS 26 or later."}
						</p>
						<div className="mob-card__cta">
							<a className="btn btn--ghost" id="mobIosHref" href={ios.href}>
								<Icon.Download />
								<span>{zh ? ios.label : "Download IPA"}</span>
							</a>
							<p className="mob-card__meta" id="mobIosMeta">
								{zh ? ios.meta : "IPA · needs your own Apple ID to sign"}
							</p>
						</div>
						<ol className="mob-card__steps">
							<li>{zh ? "把 IPA 下载到电脑。" : "Download the IPA to your computer."}</li>
							<li>
								{zh ? (
									<>
										电脑装 <a href="https://sideloadly.io" target="_blank" rel="noopener noreferrer">Sideloadly</a>，手机连上电脑，填入 Apple ID 后签名安装。
									</>
								) : (
									<>
										Install <a href="https://sideloadly.io" target="_blank" rel="noopener noreferrer">Sideloadly</a> on the computer, plug in the phone, and sign with your Apple ID.
									</>
								)}
							</li>
							<li>{zh ? "免费账号签出的 App 有效期 7 天，到期重签一次即可。" : "Builds signed with a free account last 7 days; re-sign when they expire."}</li>
							<li>{zh ? "打开 App，在桌面上点「手机扫码连接」完成配对。" : "Open the app and pair it via “Connect by QR code” on the desktop."}</li>
						</ol>
					</article>

					<article className={platform === "android" ? "mob-card is-detected reveal" : "mob-card reveal"} data-mob="android">
						<header className="mob-card__head">
							<h3 className="mob-card__title">Android</h3>
							<p className="mob-card__tag">{zh ? "APK 直装" : "Direct APK install"}</p>
						</header>
						<p className="mob-card__desc">
							{zh
								? "下载 APK 直接安装，不需要应用商店。arm64-v8a 架构，Android 8.0 或更高。"
								: "Install the APK directly, no app store involved. arm64-v8a, Android 8.0 or later."}
						</p>
						<div className="mob-card__cta">
							<a className="btn btn--ghost" id="mobAndroidHref" href={android.href}>
								<Icon.Download />
								<span>{zh ? android.label : "Download APK"}</span>
							</a>
							<p className="mob-card__meta" id="mobAndroidMeta">
								{zh ? android.meta : "arm64-v8a · direct install"}
							</p>
						</div>
						<ol className="mob-card__steps">
							<li>{zh ? "用手机浏览器打开本页，下载 APK。" : "Open this page in your phone's browser and download the APK."}</li>
							<li>{zh ? "按系统提示允许「安装未知来源应用」，然后安装。" : "Allow “Install unknown apps” when the system asks, then install."}</li>
							<li>{zh ? "桌面上点「手机扫码连接」，扫码完成配对。" : "Tap “Connect by QR code” on the desktop and scan it to pair."}</li>
						</ol>
					</article>
				</div>
			</div>
		</section>
	);
}

const INSTALLER_PATTERN = /\.(?:dmg|zip|exe|msi|appimage|deb|rpm|apk|ipa)$/i;

function assetOrder(name: string): number {
	const lower = name.toLowerCase();
	if (lower.includes("arm64") && lower.endsWith(".dmg")) return 0;
	if (lower.includes("arm64") && lower.endsWith(".zip")) return 1;
	if (lower.endsWith(".dmg")) return 2;
	if (lower.includes("-mac.zip")) return 3;
	if (lower.endsWith(".exe")) return 4;
	if (lower.endsWith(".msi")) return 5;
	if (lower.includes("win") && lower.endsWith(".zip")) return 6;
	if (lower.endsWith(".appimage")) return 7;
	if (lower.endsWith(".deb")) return 8;
	if (lower.endsWith(".rpm")) return 9;
	if (lower.endsWith(".apk")) return 10;
	if (lower.endsWith(".ipa")) return 11;
	return 12;
}

export function assetLabel(asset: ReleaseAsset): string {
	const name = asset.name;
	const lower = name.toLowerCase();
	if (lower.includes("arm64") && lower.endsWith(".dmg")) return "macOS Apple Silicon · DMG";
	if (lower.includes("arm64") && lower.endsWith(".zip")) return "macOS Apple Silicon · ZIP";
	if (lower.endsWith(".dmg")) return "macOS Intel · DMG";
	if (lower.includes("-mac.zip")) return "macOS Intel · ZIP";
	if (lower.endsWith(".exe")) return "Windows x64 · Inno Setup";
	if (lower.endsWith(".msi")) return "Windows x64 · MSI";
	if (lower.includes("win") && lower.endsWith(".zip")) return "Windows x64 · ZIP";
	if (lower.endsWith(".appimage")) return "Linux x64 · AppImage";
	if (lower.endsWith(".deb")) return "Linux x64 · DEB";
	if (lower.endsWith(".rpm")) return "Linux x64 · RPM";
	if (lower.endsWith(".apk")) return "Android · APK";
	if (lower.endsWith(".ipa")) return "iOS · IPA";
	return name;
}

export function formatAssetSize(size: number | undefined): string | undefined {
	if (size === undefined) return undefined;
	if (size < 1024) return `${size} B`;
	const units = ["KB", "MB", "GB"] as const;
	let value = size / 1024;
	for (const unit of units) {
		if (value < 1024 || unit === "GB") return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${unit}`;
		value /= 1024;
	}
	return undefined;
}

export function installerAssets(release: ReleaseInfo): ReleaseAsset[] {
	return release.assets
		.filter((asset) => INSTALLER_PATTERN.test(asset.name))
		.sort((a, b) => assetOrder(a.name) - assetOrder(b.name) || a.name.localeCompare(b.name));
}

type AssetGroup = { platform: string; assets: ReleaseAsset[] };

export function groupAssets(assets: readonly ReleaseAsset[]): AssetGroup[] {
	const groups: AssetGroup[] = [];
	for (const asset of assets) {
		const platform = assetLabel(asset).split(" · ")[0];
		const group = groups.find((item) => item.platform === platform);
		if (group) group.assets.push(asset);
		else groups.push({ platform, assets: [asset] });
	}
	return groups;
}

/** 分类标签配色：新增/改进/修复/其他四档，中英标题都认。 */
export function sectionTone(title: string): string {
	if (/新增|new|added|features/i.test(title)) return "is-new";
	if (/修复|fix/i.test(title)) return "is-fix";
	if (/改进|improv/i.test(title)) return "is-improve";
	return "is-other";
}

function ReleaseCard({
	release,
	current,
	open,
}: {
	release: ReleaseInfo;
	current: boolean;
	open: boolean;
}) {
	const { lang } = useLang();
	const zh = lang === "zh";
	const assets = installerAssets(release);
	const notes = parseReleaseNotes(release.body, lang);
	const noteCount = notes.reduce((sum, section) => sum + section.items.length, 0);
	// 日期统一口径：releases.json 的 CHANGELOG 日期优先，按 UTC 格式化，
	// 与每版独立页同一天，不因访客时区差一天。
	const dateText = releaseDate(release);
	const published = dateText
		? new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", { dateStyle: "medium", timeZone: "UTC" }).format(
				new Date(`${dateText}T00:00:00Z`),
			)
		: undefined;

	return (
		<details className={current ? "dl-release is-current" : "dl-release"} open={open}>
			<summary className="dl-release__summary">
				<span className="dl-release__dot" aria-hidden="true" />
				<span className="dl-release__head">
					<span className="dl-release__version-row">
						<span className="dl-release__version">v{release.version}</span>
						{current ? <span className="dl-release__badge">{zh ? "当前版本" : "Current"}</span> : null}
					</span>
					<span className="dl-release__meta">
						{published ? <span>{published}</span> : null}
						{noteCount > 0 ? (
							<span>{zh ? `${noteCount} 条更新` : `${noteCount} changes`}</span>
						) : null}
						<span>{zh ? `${assets.length} 个安装包` : `${assets.length} installers`}</span>
					</span>
				</span>
				<span className="dl-release__toggle">
					{zh ? "更新内容与下载" : "Notes & downloads"}
					<Icon.Chevron className="ico-chevron" />
				</span>
			</summary>

			<div className="dl-release__body">
				<div className="dl-release__notes">
					<h3 className="dl-release__block-title">{zh ? "这一版更新了什么" : "What's in this release"}</h3>
					{notes.length > 0 ? (
						notes.map((section) => (
							<div className="dl-notes__section" key={section.title || "notes"}>
								{section.title ? (
									<span className={`dl-notes__tag ${sectionTone(section.title)}`}>{section.title}</span>
								) : null}
								<ul className="dl-notes__list">
									{section.items.map((item, index) => (
										<li key={index}>
											{item.lead ? <strong>{item.lead}</strong> : null}
											{item.lead ? " " : null}
											{item.text}
										</li>
									))}
								</ul>
							</div>
						))
					) : (
						<p className="dl-history__empty">
							{zh ? "更新说明暂未同步到本页，" : "Release notes have not synced here yet. "}
							<a href={release.htmlUrl} target="_blank" rel="noopener noreferrer">
								{zh ? "在 GitHub 查看这一版" : "View this release on GitHub"}
							</a>
							{zh ? "。" : "."}
						</p>
					)}
				</div>

				<div className="dl-release__downloads">
					<p className="dl-release__detail-link">
						<a href={`/download/${release.version}/`}>
							{zh ? "打开这一版的独立页面 →" : "Open this release's page →"}
						</a>
					</p>
					<h3 className="dl-release__block-title">{zh ? "下载安装包" : "Download installers"}</h3>
					{assets.length > 0 ? (
						groupAssets(assets).map((group) => (
							<div className="dl-dl-group" key={group.platform}>
								<p className="dl-dl-group__platform">{group.platform}</p>
								<ul className="dl-dl-group__list">
									{group.assets.map((asset) => {
										const size = formatAssetSize(asset.size);
										const format = assetLabel(asset).split(" · ").slice(1).join(" · ") || asset.name;
										return (
											<li key={`${asset.name}-${asset.url}`}>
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
												{asset.sha256 ? (
													<code className="dl-sha" title={asset.sha256}>
														SHA-256 {asset.sha256.slice(0, 16)}…
													</code>
												) : null}
											</li>
										);
									})}
								</ul>
							</div>
						))
					) : (
						<p className="dl-history__empty">
							{zh ? "该版本暂未列出安装包，" : "No installers are listed for this release. "}
							<a href={release.htmlUrl} target="_blank" rel="noopener noreferrer">
								{zh ? "在 GitHub 查看" : "View it on GitHub"}
							</a>
							{zh ? "。" : "."}
						</p>
					)}
				</div>
			</div>
		</details>
	);
}

function History({ currentVersion }: { currentVersion: string }) {
	const { lang } = useLang();
	const zh = lang === "zh";
	const [releases, setReleases] = useState<ReleaseInfo[]>(() => fallbackReleases(currentVersion));
	const [remoteLoaded, setRemoteLoaded] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		fetchReleaseHistoryResult(currentVersion, { signal: controller.signal }).then((history) => {
			if (controller.signal.aborted) return;
			setReleases(history.releases);
			setRemoteLoaded(history.remote);
		});
		return () => controller.abort();
		// currentVersion 只用于首屏回退；实时版本随后变化时由下面的回退同步处理。
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (!remoteLoaded) setReleases(fallbackReleases(currentVersion));
	}, [currentVersion, remoteLoaded]);

	return (
		<section className="band band--tight" id="dlHistory">
			<div className="wrap">
				<header className="section-head reveal">
					<p className="eyebrow">{zh ? "版本与更新" : "Versions & changes"}</p>
					<h2 className="display display--sm">
						{zh ? "每一版更新了什么，都能在这里下载" : "See what changed in every release — and download it"}
					</h2>
					<p className="lede">
						{zh
							? "展开任一版本查看更新内容，并按平台下载安装包。历史版本不再获得更新，建议优先使用当前版本。"
							: "Expand any release to read its changes and download platform installers. Older releases no longer receive updates, so the current version is recommended."}
					</p>
				</header>

				<div className="dl-timeline reveal">
					{releases.map((release, index) => (
						<ReleaseCard
							key={release.version}
							release={release}
							current={release.version === currentVersion}
							open={index === 0}
						/>
					))}
				</div>

				<p className="dl-history__all">
					<a href={RELEASES_PAGE_URL} target="_blank" rel="noopener noreferrer">
						{zh ? "在 GitHub 查看全部版本与发布说明" : "See all releases and notes on GitHub"}
					</a>
				</p>
			</div>
		</section>
	);
}

export function DownloadPage() {
	const { lang } = useLang();
	const zh = lang === "zh";
	const [version, setVersion] = useState(DOWNLOAD_VERSION);
	const [latestAssets, setLatestAssets] = useState<readonly ReleaseAsset[]>([]);

	useEffect(() => {
		const controller = new AbortController();
		fetchLatestRelease(DOWNLOAD_VERSION, { signal: controller.signal }).then((latest) => {
			if (controller.signal.aborted) return;
			setVersion(latest.version);
			setLatestAssets(latest.release?.assets ?? []);
		});
		return () => controller.abort();
	}, []);

	return (
		<>
			<Hero version={version} assets={latestAssets} />

			<Mobile />

			<section className="band band--tight">
				<div className="wrap">
					<header className="section-head reveal">
						<p className="eyebrow">{zh ? "电脑之外" : "Beyond the desktop"}</p>
						<h2 className="display display--sm">
							{zh ? "不装客户端，也能先用起来" : "Start before you install"}
						</h2>
					</header>
					<ul className="promises">
						<li className="promise reveal">
							<h3 className="promise__title">{zh ? "Web 版远程控制" : "Web remote control"}</h3>
							<p className="promise__desc">
								{zh
									? "浏览器打开 app.centfox.aicentos.com，配对桌面客户端后远程看会话、新建任务，任务仍跑在自己的机器上。"
									: "Open app.centfox.aicentos.com, pair with the desktop client, and check sessions or start tasks remotely — they still run on your machine."}
							</p>
							<p className="promise__desc">
								<a href="https://app.centfox.aicentos.com" target="_blank" rel="noopener noreferrer">
									app.centfox.aicentos.com
								</a>
							</p>
						</li>
						<li className="promise reveal">
							<h3 className="promise__title">CentCanvas</h3>
							<p className="promise__desc">
								{zh
									? "在线画布，预置 Aicentos 双协议渠道，填入 Key 即可生图；客户端侧栏里也能直接打开。"
									: "The online canvas with Aicentos presets for both protocols — add your key to generate images, or open it from the client sidebar."}
							</p>
							<p className="promise__desc">
								<a href="https://canvas.centfox.aicentos.com" target="_blank" rel="noopener noreferrer">
									canvas.centfox.aicentos.com
								</a>
							</p>
						</li>
						<li className="promise reveal">
							<h3 className="promise__title">{zh ? "Homebrew（macOS）" : "Homebrew (macOS)"}</h3>
							<p className="promise__desc">
								<code>brew tap aicentos/tap &amp;&amp; brew install --cask centfox</code>
							</p>
							<p className="promise__desc">
								{zh ? "Cask 指向最新版 macOS 安装包，构建未签名，首次打开需右键打开。" : "The cask points at the latest macOS build; builds are unsigned, so right-click to open the first time."}
							</p>
						</li>
					</ul>
				</div>
			</section>

			<History currentVersion={version} />

			<section className="band band--tight">
				<div className="wrap">
					<header className="section-head reveal">
						<p className="eyebrow">{zh ? "安装与版本" : "Install & versions"}</p>
						<h2 className="display display--sm">
							{zh ? "第一次装上它，可能遇到的几件事" : "A few things that can happen on the first install"}
						</h2>
						<p className="lede">
							{zh
								? "系统可能会提示安装包未经签名。请核对下载来源与版本号。"
								: "Your system may flag unsigned installers. Check the download source and version before proceeding."}
						</p>
					</header>

					<div className="dl-faq reveal">
						<div className="dl-faq__col">
							<h3 className="dl-faq__title">{zh ? "装不上 / 被拦下" : "Install blocked"}</h3>
							<dl className="dl-faq__list">
								<div>
									<dt>{zh ? "macOS 提示无法验证开发者" : "macOS says the developer cannot be verified"}</dt>
									<dd>{zh ? "右键（或 Control 点击）Centfox 选择「打开」再确认；仍被拦时到「系统设置 → 隐私与安全性」点「仍要打开」。" : "Right-click (or Control-click) Centfox, choose “Open” and confirm; if still blocked, use System Settings → Privacy & Security → “Open Anyway”."}</dd>
								</div>
								<div>
									<dt>{zh ? "Windows SmartScreen 弹窗" : "Windows SmartScreen warning"}</dt>
									<dd>
										{zh
											? "点「更多信息」→「仍要运行」。只对从本页下载的安装包这样做，来源不明时请取消安装。"
											: "Click “More info” → “Run anyway”. Only do this for installers from this page; cancel if the source is unclear."}
									</dd>
								</div>
							</dl>
						</div>
						<div className="dl-faq__col">
							<h3 className="dl-faq__title">{zh ? "版本从哪来" : "Where builds come from"}</h3>
							<dl className="dl-faq__list">
								<div>
									<dt>{zh ? `当前 v${version}` : `Current v${version}`}</dt>
									<dd>{zh ? "请从本页下载适合你系统的安装包。" : "Choose the installer for your system on this page."}</dd>
								</div>
							</dl>
						</div>
					</div>
				</div>
			</section>
		</>
	);
}
