import { Button } from "@shared/components/ui/button";
import { useTranslation } from "react-i18next";
import { useAicentosPageModel } from "../hooks/useAicentosPageModel";
import { ImportConfirmDialog } from "./ImportConfirmDialog";

/**
 * 内嵌 Aicentos 中转站：登录、充值、管 key 都在应用内完成；
 * 默认打开 /console/token 令牌页，每行 token 可一键导入 Centfox 配置双预置。
 */
export function AicentosPage({ active = true }: { active?: boolean }): JSX.Element {
	const { t } = useTranslation("aicentos");
	const model = useAicentosPageModel(active);
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-1.5">
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={t("toolbar.back")}
					title={t("toolbar.back")}
					disabled={!model.canBack}
					onClick={model.onBack}
				>
					<span className="icon-[solar--arrow-left-linear] text-[14px]" />
				</Button>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={t("toolbar.forward")}
					title={t("toolbar.forward")}
					disabled={!model.canForward}
					onClick={model.onForward}
				>
					<span className="icon-[solar--arrow-right-linear] text-[14px]" />
				</Button>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={t("toolbar.reload")}
					title={t("toolbar.reload")}
					onClick={model.onReload}
				>
					<span className="icon-[solar--refresh-linear] text-[14px]" />
				</Button>
				<span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">{t("toolbar.hint")}</span>
				<Button variant="ghost" size="sm" onClick={model.onOpenExternal}>
					<span className="icon-[solar--square-top-down-linear] text-[14px]" />
					{t("toolbar.openExternal")}
				</Button>
			</div>
			<div className="relative flex min-h-0 flex-1 bg-muted">
				{/* src 用静态 about:blank 让 guest 立即挂载，真实地址由 model 在 dom-ready 后加载。 */}
				<webview
					ref={model.webviewRef}
					src="about:blank"
					partition={model.partition}
					allowpopups={true}
					className="h-full w-full"
				/>
				{model.showSkeleton && (
					<div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted">
						<span className="icon-[solar--refresh-linear] h-6 w-6 animate-spin text-muted-foreground/60" />
						<span className="text-[12px] text-muted-foreground/70">{t("toolbar.loading")}</span>
					</div>
				)}
				{model.loading && !model.showSkeleton && (
					<div className="pointer-events-none absolute right-2 top-2 flex items-center gap-1.5 rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground shadow-sm">
						<span className="icon-[solar--refresh-linear] h-3.5 w-3.5 animate-spin" />
						{t("toolbar.loading")}
					</div>
				)}
				{model.failed && (
					<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted p-6 text-center">
						<span className="icon-[solar--danger-triangle-linear] h-8 w-8 text-muted-foreground/40" />
						<span className="text-[12px] text-muted-foreground/70">{t("toolbar.failed")}</span>
						<Button variant="outline" size="sm" onClick={model.onRetry}>
							{t("toolbar.retry")}
						</Button>
					</div>
				)}
			</div>
			<ImportConfirmDialog
				pending={model.pendingImport}
				onToggleProtocol={model.onToggleProtocol}
				onConfirm={model.onConfirmImport}
				onCancel={model.onCancelImport}
			/>
		</div>
	);
}
