import { CENTFOX_DOWNLOAD_URL, CENTFOX_FEEDBACK_URL, CENTFOX_WEBSITE_URL, openCentfoxDocs } from "@shared/centfox-links";
import { LAUNCH_TIPS, openLaunchTipsReplay, selectLatestLaunchTips } from "@domains/launch-tips";
import { openSetupWizard } from "@domains/setup-wizard";
import { useAppIcon } from "@shared/hooks/useAppIcon";
import { useUpdateCheckerModel } from "@shared/hooks/useUpdateCheckerModel";
import { shouldShowUpdateDetail, UpdateCheckerAction, UpdateCheckerDetail } from "@centfox-org/theme-ui/overlays";
import { type AboutSettingsLink, AboutSettingsView } from "@centfox-org/theme-ui/settings";
import { officialPluginCatalogAtom, updateCenterOpenAtom, updaterStateAtom } from "@shared/store/atoms";
import { summarizeUpdates } from "@shared/update-center/update-summary";
import { useAtomValue, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { useAppIconPreview } from "../useAppIconPreview";
import { SETTINGS_SECTION } from "../registry";
import { recordSettingsUsage } from "./recordSettingsUsage";
import { useSettingsPageHeader } from "./useSettingsPageHeader";
import { SquircleIcon } from "./SquircleIcon";

function openExternal(url: string): () => void {
	return () => void window.centfox.shell.openExternal(url);
}

export function AboutSettings(): JSX.Element {
	const { t } = useTranslation("settings");
	const updates = useUpdateCheckerModel();
	const updaterState = useAtomValue(updaterStateAtom);
	const pluginCatalog = useAtomValue(officialPluginCatalogAtom);
	const openUpdateCenter = useSetAtom(updateCenterOpenAtom);
	const pendingUpdates = summarizeUpdates(updaterState, pluginCatalog).total;
	// 顶部图标跟设置 → 外观里选的应用图标一致；换图标时主进程广播，这里跟着换。
	const { iconId: appIconId } = useAppIcon();
	const appIconPreview = useAppIconPreview(appIconId);
	useSettingsPageHeader({ title: t("tabAbout") });
	const launchTips = updates.currentVersion
		? selectLatestLaunchTips(LAUNCH_TIPS, updates.currentVersion)
		: undefined;

	const links: AboutSettingsLink[] = [
		{
			id: "update-center",
			icon: <span aria-hidden className="icon-[solar--refresh-linear] size-4" />,
			title: pendingUpdates > 0 ? t("aboutUpdatesBadge", { count: pendingUpdates }) : t("aboutUpdates"),
			description: t("aboutUpdatesDescription"),
			actionLabel: t("aboutUpdatesAction"),
			onOpen: () => openUpdateCenter(true),
		},
		{
			id: "website",
			icon: <span aria-hidden className="icon-[mdi--web] size-4" />,
			title: t("aboutWebsite"),
			description: t("aboutWebsiteDescription"),
			actionLabel: t("aboutWebsiteAction"),
			onOpen: openExternal(CENTFOX_WEBSITE_URL),
		},
		{
			id: "github",
			icon: <span aria-hidden className="icon-[mdi--book-open-outline] size-4" />,
			title: t("aboutGithub"),
			description: t("aboutGithubDescription"),
			actionLabel: t("aboutGithubAction"),
			onOpen: openCentfoxDocs,
		},
		{
			id: "issues",
			icon: <span aria-hidden className="icon-[mdi--bug-outline] size-4" />,
			title: t("aboutIssues"),
			description: t("aboutIssuesDescription"),
			actionLabel: t("aboutIssuesAction"),
			onOpen: openExternal(CENTFOX_FEEDBACK_URL),
		},
		{
			id: "releases",
			icon: <span aria-hidden className="icon-[mdi--download] size-4" />,
			title: t("aboutReleases"),
			description: t("aboutReleasesDescription"),
			actionLabel: t("aboutReleasesAction"),
			onOpen: openExternal(CENTFOX_DOWNLOAD_URL),
		},
	];

	return (
		<AboutSettingsView
			// 固定用出厂图标的同一张图（monogram-m），尺寸与设置页/侧栏一致（80px squircle）。
			// 上游这里是「当前选中的应用图标」；本仓按需求固定，换回动态只改这一处 key。
			appIcon={
				<span role="img" aria-label="Centfox" className="flex shrink-0">
					<SquircleIcon src={appIconPreview} className="size-20" />
				</span>
			}
			appName="Centfox"
			versionText={updates.currentVersion ? t("aboutVersion", { version: updates.currentVersion }) : ""}
			labels={{
				version: t(SETTINGS_SECTION["about-version"].titleKey),
				community: t(SETTINGS_SECTION["about-community"].titleKey),
				currentVersion: t("appVersion"),
			}}
			sections={{
				version: SETTINGS_SECTION["about-version"],
				community: SETTINGS_SECTION["about-community"],
			}}
			updatesDescription={updates.statusText}
			updatesAction={
				<UpdateCheckerAction
					checking={updates.checking}
					labels={updates.labels}
					onCheck={updates.onCheck}
					onViewCurrent={updates.onViewCurrent}
					phase={updates.phase}
					progress={updates.progress}
				/>
			}
			/*
			 * 详情卡片是下载 / 重启**唯一**的入口——更新对话框目前没有挂载点，所以这张卡片
			 * 不能被当成「重复的残留」删掉：上一版就删过一次，结果是用户看到「有新版本」
			 * 却没有按钮可点。从通用页搬到关于页时整张卡片一起搬，不拆只留按钮。
			 */
			updatesDetail={
				/* 空闲时详情什么都不画，传节点会让版本行多出一条悬空的收尾线。 */
				shouldShowUpdateDetail(updates.phase) ? (
					<UpdateCheckerDetail
						currentVersion={updates.currentVersion}
						labels={updates.labels}
						latestVersion={updates.latestVersion}
						onPrimary={updates.onPrimary}
						phase={updates.phase}
						progress={updates.progress}
						releaseNote={updates.releaseNote}
					/>
				) : undefined
			}
			launchTipsAction={
				launchTips
					? {
							title: t("aboutLaunchTips"),
							actionLabel: t("aboutLaunchTipsReplay"),
							onReplay: openLaunchTipsReplay,
						}
					: undefined
			}
			appGuideAction={{
				title: t("startAppGuide"),
				actionLabel: t("startAppGuideAction"),
				onStart: () => {
					openSetupWizard();
					recordSettingsUsage({ tab: "about", action: "selected", target: "setup-guide" });
				},
			}}
			links={links}
		/>
	);
}
