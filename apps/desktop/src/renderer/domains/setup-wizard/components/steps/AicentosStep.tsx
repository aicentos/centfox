import { AicentosPage } from "@domains/aicentos";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { hasImportedAicentosKey } from "../../services/onboarding-models";

const GUIDE_KEYS = ["guide1", "guide2", "guide3"] as const;
/** 导入在内嵌页完成、配置落盘在主进程；轮询配置感知导入成功，不改导入协议。 */
const IMPORT_POLL_MS = 1500;

/**
 * 登录 Aicentos → 推荐分组建 Key → 一键导入：直接复用内嵌 Aicentos 面板
 * （含注入的「导入到 Centfox」按钮与协议确认框），本步只加引导文案与完成感知。
 */
export function AicentosStep(): JSX.Element {
	const { t } = useTranslation("common");
	const [imported, setImported] = useState(false);

	useEffect(() => {
		let cancelled = false;
		const check = async () => {
			try {
				const config = await window.centfox.models.get();
				if (!cancelled) setImported(hasImportedAicentosKey(config));
			} catch {
				// 配置读取失败不阻塞引导，用户仍可跳过稍后导入。
			}
		};
		void check();
		const timer = window.setInterval(() => void check(), IMPORT_POLL_MS);
		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, []);

	return (
		<div className="flex h-full min-h-0 w-full flex-col gap-3 text-left">
			<div>
				<h2 className="text-[20px] font-bold text-foreground">{t("setupWizard.aicentos.title")}</h2>
				<p className="mt-1 text-[13px] text-muted-foreground">{t("setupWizard.aicentos.subtitle")}</p>
				<ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
					{GUIDE_KEYS.map((key, index) => (
						<li key={key} className="flex items-center gap-1.5">
							<span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary/10 text-[10px] font-medium text-primary">
								{index + 1}
							</span>
							{t(`setupWizard.aicentos.${key}`)}
						</li>
					))}
				</ol>
			</div>
			<div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-border/50 bg-card/40">
				<AicentosPage active />
			</div>
			<p
				role="status"
				className={
					imported
						? "flex items-center gap-1.5 text-[12px] font-medium text-emerald-400"
						: "text-[12px] text-muted-foreground"
				}
			>
				{imported ? <span aria-hidden className="icon-[solar--check-circle-linear] h-4 w-4" /> : null}
				{imported ? t("setupWizard.aicentos.imported") : t("setupWizard.aicentos.waiting")}
			</p>
		</div>
	);
}
