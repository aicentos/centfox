import { Button, Input, cn } from "@centfox-org/ui";
import type { JSX } from "react";

export interface PresetProviderModelRowView {
	readonly contextWindow?: number | null;
	readonly hasReasoning?: boolean;
	readonly hasVision?: boolean;
	readonly id: string;
	readonly name: string;
	readonly price?: string | null;
	/** 上游声明的思考档位；有值时在行内列出来。 */
	readonly reasoningLevels?: readonly string[];
	/** 连通测试状态；宿主不提供测试时留空，整颗按钮不渲染。 */
	readonly test?: PresetProviderModelTestState;
	/** 模型级停用：行内显示已禁用徽标，整行置灰且不显示测试通过状态。 */
	readonly disabled?: boolean;
	/** 当前默认模型：行内打标。 */
	readonly isDefault?: boolean;
	/** 系列分组名（宿主已本地化）；与上一行不同时渲染分组头。 */
	readonly groupLabel?: string;
	/** 非对话模型的类型徽标（宿主已本地化，如「图像」「Embedding」）；对话模型留空。 */
	readonly kindLabel?: string;
	/** 是否可做对话连通测试；非对话模型为 false，不渲染勾选与测试按钮。缺省 true。 */
	readonly testable?: boolean;
	/** 上次测试时间文案（宿主格式化）；无测试记录时留空。 */
	readonly testedAtLabel?: string;
}

export type PresetProviderModelTestState =
	| { readonly status: "testing" }
	| { readonly status: "ok"; readonly message?: string; readonly durationMs?: number; readonly testedAt?: number }
	| {
			readonly status: "fail";
			readonly message?: string;
			readonly detail?: string;
			readonly durationMs?: number;
			readonly testedAt?: number;
	  };

/** 模型列表上方工具栏：批量测试 / 一键启用可用 / 同步渠道模型。宿主不提供时不渲染。 */
export interface PresetProviderModelsToolbar {
	readonly batchTesting: boolean;
	readonly canEnableAvailable: boolean;
	readonly syncing: boolean;
	readonly batchBusy?: boolean;
	readonly onBatchTest: (ids: readonly string[]) => void;
	readonly onCancelBatchTest: () => void;
	readonly onEnableAvailable: (ids?: readonly string[]) => void;
	readonly onSyncModels: () => void;
	/** 上次批量操作结果文案（宿主拼装）；没有时不渲染。 */
	readonly lastResult?: string;
}

/** 列表过滤/排序控件状态；宿主不提供时不渲染。 */
export interface PresetProviderModelsListControls {
	readonly onlyEnabled: boolean;
	readonly onOnlyEnabledChange: (value: boolean) => void;
	readonly collapseDisabled: boolean;
	readonly onCollapseDisabledChange: (value: boolean) => void;
	readonly disabledCount: number;
	readonly sortByLatency: boolean;
	readonly onSortByLatencyChange: (value: boolean) => void;
}

export interface PresetProviderModelsListViewLabels {
	readonly clearSearch: string;
	readonly listLabel: string;
	readonly noMatchingModels: string;
	readonly noModels: string;
	readonly testModel: (model: string) => string;
	readonly testOk: string;
	readonly testFailed: string;
	readonly perMillionTokens: string;
	readonly searchPlaceholder: string;
	readonly thinking: string;
	readonly batchTest: string;
	readonly selectVisible: string;
	readonly clearSelection: string;
	readonly selectModel: (id: string) => string;
	readonly cancelTest: string;
	readonly enableAvailable: string;
	readonly syncModels: string;
	readonly syncingModels: string;
	readonly modelDisabled: string;
	readonly defaultModelBadge: string;
	readonly onlyEnabled: string;
	readonly collapseDisabled: (count: number) => string;
	readonly expandDisabled: (count: number) => string;
	readonly sortByLatency: string;
}

export interface PresetProviderModelsListViewProps {
	readonly labels: PresetProviderModelsListViewLabels;
	readonly modelRows: readonly PresetProviderModelRowView[];
	readonly onSearchQueryChange: (value: string) => void;
	/** 逐行测试连通；缺省时不渲染测试按钮（服务商未采纳，无从探测）。 */
	readonly onTestModel?: (model: string) => void;
	readonly searchQuery: string;
	readonly totalModelCount: number;
	readonly toolbar?: PresetProviderModelsToolbar;
	readonly controls?: PresetProviderModelsListControls;
	readonly selection?: {
		readonly selected: ReadonlySet<string>;
		readonly targets: readonly string[];
		readonly testing: boolean;
		readonly select: (ids: readonly string[], checked: boolean) => void;
		readonly clear: () => void;
	};
}

export function PresetProviderModelsListView({
	labels,
	modelRows,
	onSearchQueryChange,
	onTestModel,
	searchQuery,
	totalModelCount,
	toolbar,
	controls,
	selection,
}: PresetProviderModelsListViewProps): JSX.Element {
	const visibleIds = modelRows.filter((model) => !model.disabled && model.testable !== false).map(({ id }) => id);
	const allChecked = visibleIds.length > 0 && visibleIds.every((id) => selection?.selected.has(id));
	return (
		<div className="border-t border-border bg-secondary/30">
			{toolbar && totalModelCount > 0 && (
				<div className="flex flex-wrap items-center gap-1.5 px-5 pt-2 pl-12">
					{toolbar.batchTesting ? (
						<button
							type="button"
							onClick={toolbar.onCancelBatchTest}
							className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-background/60 px-2 text-[11px] text-foreground transition-colors hover:bg-accent"
						>
							<span aria-hidden="true" className="icon-[solar--stop-circle-linear] size-3.5" />
							{labels.cancelTest}
						</button>
					) : (
						<button
							type="button"
							onClick={() => selection && toolbar.onBatchTest(selection.targets)}
							disabled={toolbar.batchBusy || selection?.testing || !selection?.targets.length}
							className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-background/60 px-2 text-[11px] text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
						>
							<span aria-hidden="true" className="icon-[mdi--access-point] size-3.5" />
							{labels.batchTest}
						</button>
					)}
					<button
						type="button"
						onClick={() => toolbar.onEnableAvailable(selection?.targets)}
						disabled={!toolbar.canEnableAvailable || toolbar.batchTesting || selection?.testing}
						className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-background/60 px-2 text-[11px] text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span aria-hidden="true" className="icon-[mdi--check-circle-outline] size-3.5" />
						{labels.enableAvailable}
					</button>
					<button
						type="button"
						onClick={toolbar.onSyncModels}
						disabled={toolbar.syncing}
						className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-background/60 px-2 text-[11px] text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span
							aria-hidden="true"
							className={cn("icon-[solar--refresh-linear] size-3.5", toolbar.syncing && "animate-spin")}
						/>
						{toolbar.syncing ? labels.syncingModels : labels.syncModels}
					</button>
				</div>
			)}
			{toolbar?.lastResult && (
				<div aria-live="polite" className="px-5 pt-1.5 pl-12 text-[11px] text-muted-foreground">
					{toolbar.lastResult}
				</div>
			)}
			{controls && totalModelCount > 0 && (
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pt-2 pl-12 text-[11px] text-muted-foreground">
					<label className="flex cursor-pointer items-center gap-1.5">
						<input
							type="checkbox"
							className="accent-primary"
							checked={controls.onlyEnabled}
							onChange={(event) => controls.onOnlyEnabledChange(event.currentTarget.checked)}
						/>
						{labels.onlyEnabled}
					</label>
					{controls.disabledCount > 0 && (
						<button
							type="button"
							aria-expanded={!controls.collapseDisabled}
							onClick={() => controls.onCollapseDisabledChange(!controls.collapseDisabled)}
							className="transition-colors hover:text-foreground"
						>
							{controls.collapseDisabled
								? labels.expandDisabled(controls.disabledCount)
								: labels.collapseDisabled(controls.disabledCount)}
						</button>
					)}
					<label className="flex cursor-pointer items-center gap-1.5">
						<input
							type="checkbox"
							className="accent-primary"
							checked={controls.sortByLatency}
							onChange={(event) => controls.onSortByLatencyChange(event.currentTarget.checked)}
						/>
						{labels.sortByLatency}
					</label>
				</div>
			)}
			{totalModelCount > 0 && (
				<div className="px-5 py-2 pl-12">
					<div className="relative">
						<span
							aria-hidden="true"
							className="icon-[solar--magnifer-linear] pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/60"
						/>
						<Input
							type="search"
							value={searchQuery}
							onChange={(event) => onSearchQueryChange(event.target.value)}
							placeholder={labels.searchPlaceholder}
							aria-label={labels.searchPlaceholder}
							className="h-7 bg-background/40 pl-8 pr-8 text-[11px]"
						/>
						{searchQuery && (
							<button
								type="button"
								onClick={() => onSearchQueryChange("")}
								aria-label={labels.clearSearch}
								className="absolute right-1.5 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
							>
								<span aria-hidden="true" className="icon-[solar--close-circle-linear] size-3.5" />
							</button>
						)}
					</div>
				</div>
			)}
			{selection && totalModelCount > 0 && (
				<div className="flex items-center gap-3 px-5 pb-1 pl-12 text-[11px] text-muted-foreground">
					<label className="flex cursor-pointer items-center gap-2">
						<input
							type="checkbox"
							className="accent-primary"
							checked={allChecked}
							disabled={!visibleIds.length || toolbar?.batchTesting}
							onChange={(event) => selection.select(visibleIds, event.currentTarget.checked)}
						/>
						{labels.selectVisible}
					</label>
					{selection.targets.length > 0 && (
						<Button
							variant="ghost"
							size="sm"
							className="h-6 px-2 text-[11px]"
							disabled={toolbar?.batchTesting}
							onClick={selection.clear}
						>
							{labels.clearSelection}
						</Button>
					)}
				</div>
			)}
			<div
				role="region"
				aria-label={labels.listLabel}
				tabIndex={0}
				className="max-h-[min(24rem,50vh)] overflow-y-auto overscroll-contain outline-none focus-visible:ring-1 focus-visible:ring-ring/60"
			>
				{modelRows.length === 0 && (
					<div aria-live="polite" className="px-5 py-4 text-center text-[12px] text-muted-foreground">
						{totalModelCount > 0 ? labels.noMatchingModels : labels.noModels}
					</div>
				)}
				{modelRows.map((model, index) => (
					<div key={model.id}>
						{model.groupLabel && model.groupLabel !== modelRows[index - 1]?.groupLabel && (
							<div className="px-5 pt-2.5 pb-0.5 pl-12 text-[10px] font-medium tracking-wide text-muted-foreground/80 uppercase">
								{model.groupLabel}
							</div>
						)}
					<div
						key={model.id}
						className="flex items-start gap-2 border-b border-border/50 px-5 py-2 pl-12 [content-visibility:auto] [contain-intrinsic-size:auto_44px] last:border-b-0"
					>
						{selection && model.testable !== false && (
							<input
								type="checkbox"
								className="mt-0.5 shrink-0 accent-primary"
								aria-label={labels.selectModel(model.id)}
								checked={!model.disabled && selection.selected.has(model.id)}
								disabled={toolbar?.batchTesting || model.disabled}
								onChange={(event) => selection.select([model.id], event.currentTarget.checked)}
							/>
						)}
						<div className="min-w-0 flex-1">
							<div className="flex min-w-0 items-center gap-1.5">
								<span className="truncate text-[12px] text-foreground">{model.name}</span>
								{model.isDefault && (
									<span className="shrink-0 rounded bg-primary/10 px-1 py-0.5 text-[9px] text-primary">
										{labels.defaultModelBadge}
									</span>
								)}
								{model.kindLabel && (
									<span className="shrink-0 rounded bg-accent px-1 py-0.5 text-[9px] text-muted-foreground">
										{model.kindLabel}
									</span>
								)}
							</div>
							{model.name !== model.id && (
								<div className="truncate text-[10px] text-muted-foreground/70">{model.id}</div>
							)}
							<div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
								{model.contextWindow != null && <span>{(model.contextWindow / 1024).toFixed(0)}K ctx</span>}
								{model.disabled && (
									<span className="rounded bg-destructive/10 px-1 py-0.5 text-[9px] text-destructive">
										{labels.modelDisabled}
									</span>
								)}
								{!model.disabled && model.test?.status === "ok" && model.test.durationMs != null && (
									<span className={latencyClassName(model.test.durationMs)}>{model.test.durationMs}ms</span>
								)}
								{!model.disabled && model.testedAtLabel && <span>{model.testedAtLabel}</span>}
								{model.test?.status === "fail" && model.test.message && (
									<span className="max-w-[16rem] truncate text-amber-600" title={model.test.detail ?? model.test.message}>
										{model.test.message}
									</span>
								)}
								{model.hasVision && (
									<span className="rounded bg-primary/10 px-1 py-0.5 text-[9px] text-primary">vision</span>
								)}
								{model.hasReasoning && (
									<span className="rounded bg-accent px-1 py-0.5 text-[9px] text-muted-foreground">
										{labels.thinking}
									</span>
								)}
							</div>
							{model.reasoningLevels && model.reasoningLevels.length > 0 && (
								<div className="mt-0.5 truncate text-[10px] text-muted-foreground/70">
									{labels.thinking} · {model.reasoningLevels.join(" / ")}
								</div>
							)}
							{model.price && (
								<div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground/80">
									<span>{model.price}</span>
									<span className="rounded bg-accent px-1 py-0.5 text-[9px] text-muted-foreground">
										{labels.perMillionTokens}
									</span>
								</div>
							)}
						</div>
						{onTestModel && (
							<ModelTestButton
								labels={labels}
								model={model}
								onTest={onTestModel}
								busy={Boolean(toolbar?.batchTesting)}
							/>
						)}
					</div>
					</div>
				))}
			</div>
		</div>
	);
}

/** 三态连通测试：转圈 / 绿勾 / 红三角，失败时把原因放进 title。 */
function ModelTestButton({
	labels,
	model,
	onTest,
	busy,
}: {
	readonly busy: boolean;
	readonly labels: PresetProviderModelsListViewLabels;
	readonly model: PresetProviderModelRowView;
	readonly onTest: (model: string) => void;
}): JSX.Element {
	const state = model.test;
	const testing = state?.status === "testing";
	const title =
		state?.status === "fail"
			? (state.detail ?? state.message ?? labels.testFailed)
			: state?.status === "ok"
				? (state.message ?? labels.testOk)
				: labels.testModel(model.name);
	return (
		<button
			type="button"
			onClick={() => onTest(model.id)}
			disabled={testing || busy}
			title={title}
			aria-label={title}
			aria-busy={testing}
			className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
		>
			{state?.status === "ok" && !model.disabled ? (
				<span aria-hidden="true" className="icon-[mdi--check-circle] size-3.5 text-emerald-500" />
			) : state?.status === "fail" ? (
				<span aria-hidden="true" className="icon-[solar--danger-triangle-linear] size-3.5 text-amber-500" />
			) : (
				<span aria-hidden="true" className={cn("icon-[mdi--access-point] size-3.5", testing && "animate-pulse")} />
			)}
		</button>
	);
}

/** 延迟分档色：<1.5s 绿、<3s 黄、其余红。 */
function latencyClassName(durationMs: number): string {
	if (durationMs < 1500) return "text-emerald-600";
	if (durationMs < 3000) return "text-amber-600";
	return "text-destructive";
}
