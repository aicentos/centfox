import type { ModelsConfigData } from "@preload/api";
import { cn } from "@shared/lib/utils";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { listSelectableModels, pickRecommendedModel } from "../../services/onboarding-models";

/**
 * 选默认模型：候选来自已保存配置（导入或既有服务商），点选即写回
 * defaultModel 并保留其余配置原样（与设置页同一条 models.set 通道）。
 */
export function DefaultModelStep(): JSX.Element {
	const { t } = useTranslation("common");
	const [config, setConfig] = useState<ModelsConfigData | null>(null);
	const [loading, setLoading] = useState(true);
	const [saveFailed, setSaveFailed] = useState(false);

	useEffect(() => {
		let cancelled = false;
		void window.centfox.models
			.get()
			.then((next) => {
				if (!cancelled) setConfig(next);
			})
			.catch(() => undefined)
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const models = useMemo(() => listSelectableModels(config), [config]);
	const recommended = useMemo(() => pickRecommendedModel(models), [models]);
	const selected = config?.defaultModel ?? recommended?.value ?? null;

	const choose = async (value: string) => {
		if (!config) return;
		const next = { ...config, defaultModel: value };
		setConfig(next);
		setSaveFailed(false);
		try {
			await window.centfox.models.set(next);
		} catch {
			setSaveFailed(true);
		}
	};

	return (
		<div className="flex w-full flex-col gap-4 text-left">
			<div>
				<h2 className="text-[20px] font-bold text-foreground">{t("setupWizard.defaultModel.title")}</h2>
				<p className="mt-1 text-[13px] text-muted-foreground">{t("setupWizard.defaultModel.subtitle")}</p>
			</div>
			{loading ? (
				<p role="status" className="text-[13px] text-muted-foreground">
					{t("setupWizard.defaultModel.loading")}
				</p>
			) : models.length === 0 ? (
				<p className="rounded-xl border border-border/50 bg-card/40 px-3.5 py-3 text-[13px] text-muted-foreground">
					{t("setupWizard.defaultModel.empty")}
				</p>
			) : (
				<ul className="max-h-[46vh] space-y-2 overflow-y-auto pr-1" role="radiogroup" aria-label={t("setupWizard.defaultModel.title")}>
					{models.map((model) => {
						const active = model.value === selected;
						return (
							<li key={model.value}>
								<button
									type="button"
									role="radio"
									aria-checked={active}
									onClick={() => void choose(model.value)}
									className={cn(
										"flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors duration-200",
										active
											? "border-primary/40 bg-primary/10 ring-1 ring-inset ring-primary/30"
											: "border-border/50 bg-card/40 hover:border-primary/40 hover:bg-card/60",
									)}
								>
									<span
										aria-hidden
										className={cn(
											"icon-[solar--cpu-linear] h-5 w-5 shrink-0",
											active ? "text-primary" : "text-muted-foreground",
										)}
									/>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-[13px] font-medium text-foreground">
											{model.modelLabel}
										</span>
										<span className="block truncate text-[11px] text-muted-foreground">
											{model.providerLabel} · {model.modelId}
										</span>
									</span>
									{model.value === recommended?.value ? (
										<span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
											{t("setupWizard.defaultModel.recommended")}
										</span>
									) : null}
									{active ? (
										<span aria-hidden className="icon-[solar--check-circle-linear] h-4 w-4 shrink-0 text-primary" />
									) : null}
								</button>
							</li>
						);
					})}
				</ul>
			)}
			{saveFailed ? (
				<p role="alert" className="text-[12px] text-destructive">
					{t("setupWizard.defaultModel.saveFailed")}
				</p>
			) : null}
		</div>
	);
}
