import { Button } from "@shared/components/ui/button";
import { useTranslation } from "react-i18next";
import { useCanvasPageModel } from "../hooks/useCanvasPageModel";

/**
 * 内嵌 CentCanvas 画布（canvas.centfox.aicentos.com）：生图/画布编排在应用内完成；
 * 渠道已预置 Aicentos 双协议，填 Key 即可拉模型（Key 不经宿主注入）。
 */
export function CanvasPage(): JSX.Element {
	const { t } = useTranslation("aicentos");
	const model = useCanvasPageModel();
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-3 py-1.5">
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={t("canvas.toolbar.back")}
					title={t("canvas.toolbar.back")}
					disabled={!model.canBack}
					onClick={model.onBack}
				>
					<span className="icon-[solar--arrow-left-linear] text-[14px]" />
				</Button>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={t("canvas.toolbar.forward")}
					title={t("canvas.toolbar.forward")}
					disabled={!model.canForward}
					onClick={model.onForward}
				>
					<span className="icon-[solar--arrow-right-linear] text-[14px]" />
				</Button>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={t("canvas.toolbar.reload")}
					title={t("canvas.toolbar.reload")}
					onClick={model.onReload}
				>
					<span className="icon-[solar--refresh-linear] text-[14px]" />
				</Button>
				<span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
					{t("canvas.toolbar.hint")}
				</span>
				<Button variant="ghost" size="sm" onClick={model.onOpenExternal}>
					<span className="icon-[solar--square-top-down-linear] text-[14px]" />
					{t("canvas.toolbar.openExternal")}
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
						<span className="text-[12px] text-muted-foreground/70">{t("canvas.toolbar.loading")}</span>
					</div>
				)}
				{model.loading && !model.showSkeleton && (
					<div className="pointer-events-none absolute right-2 top-2 flex items-center gap-1.5 rounded-md bg-background/80 px-2 py-1 text-[11px] text-muted-foreground shadow-sm">
						<span className="icon-[solar--refresh-linear] h-3.5 w-3.5 animate-spin" />
						{t("canvas.toolbar.loading")}
					</div>
				)}
				{model.failed && (
					<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted p-6 text-center">
						<span className="icon-[solar--danger-triangle-linear] h-8 w-8 text-muted-foreground/40" />
						<span className="text-[12px] text-muted-foreground/70">{t("canvas.toolbar.failed")}</span>
						<Button variant="outline" size="sm" onClick={model.onRetry}>
							{t("canvas.toolbar.retry")}
						</Button>
					</div>
				)}
			</div>
		</div>
	);
}
