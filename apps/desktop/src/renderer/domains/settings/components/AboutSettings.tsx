import { CENTFOX_GITHUB_URL, CENTFOX_ISSUES_URL, openCentfoxGithub } from "@shared/github";
import { useAppIcon } from "@shared/hooks/useAppIcon";
import { useUpdateCheckerModel } from "@shared/hooks/useUpdateCheckerModel";
import { shouldShowUpdateDetail, UpdateCheckerAction, UpdateCheckerDetail } from "@centfox-org/theme-ui/overlays";
import { type AboutSettingsLink, AboutSettingsView } from "@centfox-org/theme-ui/settings";
import { useTranslation } from "react-i18next";
import { APP_ICON_PREVIEWS } from "../app-icon-previews";
import { SETTINGS_SECTION } from "../registry";
import { useSettingsPageHeader } from "./useSettingsPageHeader";
import { SquircleIcon } from "./SquircleIcon";

const WEBSITE_URL = "https://aicentos.com";

function openExternal(url: string): () => void {
	return () => void window.centfox.shell.openExternal(url);
}

export function AboutSettings(): JSX.Element {
	const { t } = useTranslation("settings");
	const updates = useUpdateCheckerModel();
	// 顶部图标跟设置 → 外观里选的应用图标一致；换图标时主进程广播，这里跟着换。
	const { iconId: appIconId } = useAppIcon();
	useSettingsPageHeader({ title: t("tabAbout") });

	const links: AboutSettingsLink[] = [
		{
			id: "website",
			icon: <span aria-hidden className="icon-[mdi--web] size-4" />,
			title: t("aboutWebsite"),
			description: t("aboutWebsiteDescription"),
			actionLabel: t("aboutWebsiteAction"),
			onOpen: openExternal(WEBSITE_URL),
		},
		{
			id: "github",
			icon: <span aria-hidden className="icon-[mdi--github] size-4" />,
			title: t("aboutGithub"),
			description: t("aboutGithubDescription"),
			actionLabel: t("aboutGithubAction"),
			onOpen: openCentfoxGithub,
		},
		{
			id: "issues",
			icon: <span aria-hidden className="icon-[mdi--bug-outline] size-4" />,
			title: t("aboutIssues"),
			description: t("aboutIssuesDescription"),
			actionLabel: t("aboutIssuesAction"),
			onOpen: openExternal(CENTFOX_ISSUES_URL),
		},
		{
			id: "releases",
			icon: <span aria-hidden className="icon-[mdi--tag-outline] size-4" />,
			title: t("aboutReleases"),
			description: t("aboutReleasesDescription"),
			actionLabel: t("aboutReleasesAction"),
			onOpen: openExternal(`${CENTFOX_GITHUB_URL}/releases`),
		},
	];

	return (
		<AboutSettingsView
			// 固定用出厂图标的同一张图（monogram-m），尺寸与设置页/侧栏一致（80px squircle）。
			// 上游这里是「当前选中的应用图标」；本仓按需求固定，换回动态只改这一处 key。
			appIcon={
				<span role="img" aria-label="Centfox" className="flex shrink-0">
					<SquircleIcon src={APP_ICON_PREVIEWS[appIconId]} className="size-20" />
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
					/>
				) : undefined
			}
			links={links}
		/>
	);
}
