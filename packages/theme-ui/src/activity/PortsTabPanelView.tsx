import { Button } from "@centfox-org/ui/button";
import { cn } from "@centfox-org/ui/utils";
import { type JSX, useState } from "react";
import {
	FoldedPorts,
	ForwardFailures,
	groupRows,
	IconButton,
	ManualForwardForm,
	PortsEmpty,
	PortsErrorMessage,
	PortsHeading,
	PortsScanNote,
	type PortsTabPanelViewProps,
	SectionLabel,
	SkeletonRows,
	usePortRowRenderer,
} from "./PortsTabPanelParts";

export type {
	PortForwardViewItem,
	PortForwardViewStatus,
	PortRowViewItem,
	PortScanState,
	PortsTabPanelViewLabels,
	PortsTabPanelViewProps,
} from "./PortsTabPanelParts";

/**
 * 活动面板「端口映射」页：远程项目里，远端有哪些服务在跑、哪些已经映射到本机。
 *
 * 一行一个服务，按启动时间从新到旧：刚起的那个 dev server 总在最上面。系统端口（22 这类）
 * 与内核派出的临时端口各自折叠在列表末尾——它们总在，但几乎从来不是用户要找的东西。
 * 去掉分隔线和卡片边框，只靠留白与悬停底色分组：这一页要扫的是端口号和名字，线条只会抢眼。
 */
export function PortsTabPanelView(props: PortsTabPanelViewProps): JSX.Element {
	const { rows, scanState, labels, errorMessage, onRefresh } = props;
	const [manualOpen, setManualOpen] = useState(false);
	const renderRow = usePortRowRenderer(props, true);

	const groups = groupRows(rows);
	// 已映射的单独成段放在最上面：那是用户正在用的，其余是「还可以接过来的」。
	const mapped = groups.main.filter((row) => row.forward);
	const unmapped = groups.main.filter((row) => !row.forward);
	const nothingToShow = rows.length === 0 && scanState !== "loading";
	// 没有任何东西可点时手动那行自己展开：此时它是唯一的入口，藏在「+」后面等于没有入口。
	// 远端没有扫描工具（scanUnsupported）走的正是这条路。
	const showManual = manualOpen || nothingToShow;

	const renderRow = (row: PortRowViewItem): JSX.Element => (
		<PortRow
			key={row.port}
			row={row}
			labels={labels}
			copied={copiedPort === row.port}
			editing={editingRemotePort === row.port}
			editingLocalPort={editingLocalPort}
			confirming={confirmingPort === row.port}
			terminating={terminatingPort === row.port}
			handlers={{
				onForward: () => onForward(row.port),
				onPreview: () => onPreview(row.port),
				onOpenExternal: () => onOpenExternal(row.port),
				onCopyAddress: () => onCopyAddress(row.port),
				onStartEdit: () => onStartEditLocalPort(row.port),
				onStop: () => onStop(row.port),
				onRetry: () => onRetry(row.port),
				onRequestTerminate: () => setConfirmingPort(row.port),
			}}
			onEditingLocalPortChange={onEditingLocalPortChange}
			onSubmitLocalPort={onSubmitLocalPort}
			onCancelEditLocalPort={onCancelEditLocalPort}
			onConfirmTerminate={() => {
				setConfirmingPort(undefined);
				onTerminate(row.port);
			}}
			onCancelTerminate={() => setConfirmingPort(undefined)}
		/>
	);

	if (wide) {
		const manualForm = showManual ? (
			<form onSubmit={onAddDraftPort} className="mx-0.5 rounded-2xl bg-foreground/[0.035] p-3.5">
				<div className="flex items-end gap-2">
					<PortInput
						id="ports-add-remote"
						value={draftRemotePort}
						label={labels.remotePortLabel}
						placeholder={labels.remotePortPlaceholder}
						showLabel
						className="min-w-0 flex-1"
						onChange={onDraftRemotePortChange}
					/>
					<span aria-hidden className="icon-[solar--arrow-right-linear] mb-2.5 h-4 w-4 shrink-0 text-muted-foreground/40" />
					<PortInput
						id="ports-add-local"
						value={draftLocalPort}
						label={labels.localPortLabel}
						placeholder={labels.localPortPlaceholder}
						showLabel
						className="min-w-0 flex-1"
						onChange={onDraftLocalPortChange}
					/>
					<Button type="submit" disabled={draftRemotePort.trim() === ""} className="h-9 shrink-0 rounded-lg px-4">
						{labels.add}
					</Button>
				</div>
			</form>
		) : null;
		return (
			<div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
				<section className="flex min-w-0 flex-1 flex-col">
					<header className="flex shrink-0 items-start gap-3 px-5 pt-4 pb-3">
						<div className="min-w-0 flex-1 space-y-1">
							<h3 className="font-semibold text-[14px] text-foreground tracking-tight">{labels.heading}</h3>
							{rows.length > 0 ? (
								<div className="flex items-center gap-3">
									<Stat dot="bg-emerald-500" text={labels.runningStat(running)} />
									{forwarded > 0 ? <Stat dot="bg-primary" text={labels.forwardedStat(forwarded)} /> : null}
								</div>
							) : null}
						</div>
						<IconButton
							icon={cn("icon-[solar--refresh-linear]", scanState === "loading" && "animate-spin")}
							title={labels.refresh}
							onClick={onRefresh}
						/>
					</header>
					<div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 pb-6">
						{rows.length === 0 && scanState === "loading" ? <SkeletonRows /> : null}
						{nothingToShow ? (
							<div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
								<span aria-hidden className="icon-[solar--server-square-linear] h-7 w-7 text-muted-foreground/30" />
								<span className="text-[13px] text-foreground/80">{labels.empty}</span>
								<span className="max-w-[20rem] text-[11px] text-muted-foreground/60 leading-relaxed">
									{labels.emptyHint}
								</span>
							</div>
						) : null}
						{unmapped.length > 0 ? (
							<section>
								<SectionLabel label={labels.sectionRunning} count={unmapped.length} />
								<ul className="space-y-1">{unmapped.map(renderRow)}</ul>
							</section>
						) : null}
						{unnamed.length + ephemeral.length + sensitive.length > 0 ? (
							<div className="space-y-1">
								{unnamed.length > 0 ? (
									<FoldedGroup
										icon="icon-[solar--question-circle-linear]"
										label={labels.unnamedToggle(unnamed.length)}
										title={labels.unnamedHint}
										open={unnamedOpen}
										onToggle={() => setUnnamedOpen((open) => !open)}
									>
										{unnamed.map(renderRow)}
									</FoldedGroup>
								) : null}
								{ephemeral.length > 0 ? (
									<FoldedGroup
										icon="icon-[solar--hourglass-line-linear]"
										label={labels.ephemeralToggle(ephemeral.length)}
										open={ephemeralOpen}
										onToggle={() => setEphemeralOpen((open) => !open)}
									>
										{ephemeral.map(renderRow)}
									</FoldedGroup>
								) : null}
								{sensitive.length > 0 ? (
									<FoldedGroup
										icon="icon-[solar--shield-keyhole-linear]"
										label={labels.sensitiveToggle(sensitive.length)}
										title={labels.sensitiveHint}
										open={sensitiveOpen}
										onToggle={() => setSensitiveOpen((open) => !open)}
									>
										{sensitive.map(renderRow)}
									</FoldedGroup>
								) : null}
							</div>
						) : null}
						{scanState === "unsupported" ? (
							<p className="px-3 text-[11px] text-muted-foreground/60 leading-relaxed">{labels.scanUnsupported}</p>
						) : null}
						{scanState === "failed" && scanError ? (
							<p className="px-3 text-[11px] text-destructive/80 leading-relaxed">{scanError}</p>
						) : null}
					</div>
				</section>
				<section className="flex w-[clamp(320px,42%,520px)] shrink-0 flex-col border-l border-border/50">
					<div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 pt-4 pb-4">
						{manualForm}
						{errorMessage ? (
							<p className="mx-0.5 flex gap-2 rounded-xl bg-destructive/[0.07] px-3.5 py-2.5 text-[12px] text-destructive leading-relaxed">
								<span aria-hidden className="icon-[solar--danger-circle-linear] mt-0.5 h-3.5 w-3.5 shrink-0" />
								{errorMessage}
							</p>
						) : null}
						{mapped.length > 0 ? (
							<section>
								<SectionLabel label={labels.sectionForwarded} count={mapped.length} />
								<ul className="space-y-1.5">{mapped.map(renderRow)}</ul>
							</section>
						) : (
							<p className="px-3 text-[12px] text-muted-foreground/60 leading-relaxed">{labels.sectionForwarded}</p>
						)}
						{rows
							.filter((row) => row.forward?.status === "failed" && row.forward.error)
							.map((row) => (
								<p key={row.port} className="px-3 text-[11px] text-destructive/80 leading-relaxed">
									<span className="font-mono tabular-nums">{row.port}</span>
									{": " + (row.forward?.error ?? "")}
								</p>
							))}
					</div>
				</section>
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<header className="flex shrink-0 items-start gap-3 px-5 pt-4 pb-3">
				<PortsHeading rows={rows} labels={labels} />
				<div className="flex shrink-0 items-center gap-1 pt-0.5">
					<IconButton
						icon={cn("icon-[solar--refresh-linear]", scanState === "loading" && "animate-spin")}
						title={labels.refresh}
						onClick={onRefresh}
					/>
					<Button
						variant="ghost"
						size="xs"
						title={labels.addManual}
						aria-label={labels.addManual}
						aria-pressed={showManual}
						onClick={() => setManualOpen((open) => !open)}
						className={cn(
							"h-7 gap-1 rounded-lg px-2.5 text-[12px] text-muted-foreground hover:text-foreground",
							showManual && "bg-accent text-foreground",
						)}
					>
						<span aria-hidden className="icon-[solar--add-circle-linear] h-3.5 w-3.5" />
						{labels.manualTitle}
					</Button>
				</div>
			</header>

			<div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 pb-6">
				{showManual ? <ManualForwardForm {...props} /> : null}
				{errorMessage ? <PortsErrorMessage message={errorMessage} /> : null}
				{rows.length === 0 && scanState === "loading" ? <SkeletonRows /> : null}
				{nothingToShow ? <PortsEmpty labels={labels} /> : null}

				{mapped.length > 0 ? (
					<section>
						<SectionLabel label={labels.sectionForwarded} count={mapped.length} />
						<ul className="space-y-1.5">{mapped.map(renderRow)}</ul>
					</section>
				) : null}

				{unmapped.length > 0 ? (
					<section>
						<SectionLabel label={labels.sectionRunning} count={unmapped.length} />
						<ul className="space-y-1">{unmapped.map(renderRow)}</ul>
					</section>
				) : null}

				<ForwardFailures rows={rows} />
				<FoldedPorts groups={groups} labels={labels} renderRow={renderRow} />
				<PortsScanNote {...props} />
			</div>
		</div>
	);
}
