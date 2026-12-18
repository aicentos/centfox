import { Button } from "@shared/components/ui/button";
import { Input } from "@shared/components/ui/input";
import { Textarea } from "@shared/components/ui/textarea";
import { useTranslation } from "react-i18next";
import type { ContentStudioModel } from "../hooks/useContentStudioModel";
import { shotSceneLabel, type StudioShot } from "../services/studio-model";

function ExportBlock({
	title,
	text,
	emptyText,
	copyLabel,
	downloadLabel,
	copied,
	onCopy,
	onDownload,
}: {
	title: string;
	text: string;
	emptyText?: string;
	copyLabel: string;
	downloadLabel: string;
	copied: boolean;
	onCopy(): void;
	onDownload(): void;
}): JSX.Element {
	const { t } = useTranslation("content-studio");
	return (
		<section className="rounded-xl border border-border/50 bg-card/40 px-3.5 pt-3 pb-3">
			<div className="flex items-center gap-2">
				<h3 className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{title}</h3>
				<Button variant="ghost" size="sm" disabled={!text} onClick={onCopy}>
					<span className="icon-[solar--copy-linear] h-3.5 w-3.5" />
					{copied ? t("export.copied") : copyLabel}
				</Button>
				<Button variant="outline" size="sm" disabled={!text} onClick={onDownload}>
					<span className="icon-[solar--download-linear] h-3.5 w-3.5" />
					{downloadLabel}
				</Button>
			</div>
			{text ? (
				<pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-muted/50 px-3 py-2 text-[12px] whitespace-pre-wrap text-muted-foreground">
					{text}
				</pre>
			) : (
				<p className="mt-2 text-[12px] text-muted-foreground">{emptyText}</p>
			)}
		</section>
	);
}

function ShotCard({
	shot,
	index,
	isFirst,
	isLast,
	model,
}: {
	shot: StudioShot;
	index: number;
	isFirst: boolean;
	isLast: boolean;
	model: ContentStudioModel;
}): JSX.Element {
	const { t } = useTranslation("content-studio");
	const { actions } = model;
	const sceneLabel = shotSceneLabel(shot, index);
	return (
		<section
			aria-label={sceneLabel}
			className="rounded-xl border border-border/50 bg-card/40 px-3.5 pt-3 pb-3"
		>
			<div className="flex flex-wrap items-end gap-2">
				<label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
					{t("shots.scene")}
					<Input
						className="h-8 w-24"
						value={shot.scene}
						placeholder={sceneLabel}
						onChange={(event) => actions.updateShot(shot.id, { scene: event.target.value })}
					/>
				</label>
				<label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
					{t("shots.duration")}
					<Input
						className="h-8 w-24"
						type="number"
						min={1}
						max={120}
						step={1}
						value={shot.durationSec}
						onChange={(event) =>
							actions.updateShot(shot.id, { durationSec: Number(event.target.value) })
						}
					/>
				</label>
				<div className="ml-auto flex items-center gap-1">
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("shots.moveUp")}
						title={t("shots.moveUp")}
						disabled={isFirst}
						onClick={() => actions.moveShot(shot.id, -1)}
					>
						<span className="icon-[solar--alt-arrow-up-linear] h-3.5 w-3.5" />
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("shots.moveDown")}
						title={t("shots.moveDown")}
						disabled={isLast}
						onClick={() => actions.moveShot(shot.id, 1)}
					>
						<span className="icon-[solar--alt-arrow-down-linear] h-3.5 w-3.5" />
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={t("shots.remove")}
						title={t("shots.remove")}
						onClick={() => actions.removeShot(shot.id)}
					>
						<span className="icon-[solar--trash-bin-trash-linear] h-3.5 w-3.5" />
					</Button>
					<Button
						variant="primary"
						size="sm"
						title={t("shots.generateHint")}
						disabled={!shot.prompt.trim()}
						onClick={() => actions.generateShotVideo(shot, index)}
					>
						<span className="icon-[solar--video-frame-play-horizontal-linear] h-3.5 w-3.5" />
						{t("shots.generate")}
					</Button>
				</div>
			</div>
			<label className="mt-3 flex flex-col gap-1 text-[11px] text-muted-foreground">
				{t("shots.prompt")}
				<Textarea
					className="min-h-20 text-[13px]"
					value={shot.prompt}
					placeholder={t("shots.promptPlaceholder")}
					onChange={(event) => actions.updateShot(shot.id, { prompt: event.target.value })}
				/>
			</label>
			<label className="mt-2 flex flex-col gap-1 text-[11px] text-muted-foreground">
				{t("shots.dialogue")}
				<Textarea
					className="min-h-12 text-[13px]"
					value={shot.dialogue}
					placeholder={t("shots.dialoguePlaceholder")}
					onChange={(event) => actions.updateShot(shot.id, { dialogue: event.target.value })}
				/>
			</label>
		</section>
	);
}

/** 内容创作展示层：只吃 view model + actions，不读业务状态。 */
export function ContentStudioView({ model }: { model: ContentStudioModel }): JSX.Element {
	const { t } = useTranslation("content-studio");
	const { actions, selected } = model;
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="drag-region h-12 shrink-0" />
			<header className="flex shrink-0 flex-wrap items-center gap-2 px-8 pb-3">
				<span className="icon-[solar--clapperboard-play-linear] h-5 w-5 text-primary" />
				<h1 className="text-[15px] font-semibold text-foreground">{t("title")}</h1>
				<span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
					{t("beta")}
				</span>
				<p className="w-full text-[12px] text-muted-foreground">{t("subtitle")}</p>
			</header>
			<div className="flex min-h-0 flex-1 gap-4 px-8 pb-8">
				<aside className="flex w-56 shrink-0 flex-col gap-2 overflow-y-auto">
					<div className="flex items-center gap-2">
						<h2 className="min-w-0 flex-1 text-[13px] font-medium text-foreground">
							{t("projects.heading")}
						</h2>
						<Button variant="primary" size="sm" onClick={actions.createProject}>
							<span className="icon-[solar--add-circle-linear] h-3.5 w-3.5" />
							{t("projects.new")}
						</Button>
					</div>
					{model.projects.length === 0 ? (
						<p className="rounded-xl border border-border/50 bg-card/40 px-3.5 py-3 text-[12px] text-muted-foreground">
							{t("projects.empty")}
						</p>
					) : (
						model.projects.map((project) => {
							const active = selected?.id === project.id;
							return (
								<div
									key={project.id}
									className={`flex items-start gap-1 rounded-lg px-3 py-2.5 transition-colors duration-200 hover:bg-accent/50 ${
										active ? "bg-primary/10 ring-1 ring-inset ring-primary/30" : "bg-card/40"
									}`}
								>
									<button
										type="button"
										className="min-w-0 flex-1 text-left"
										aria-current={active ? "true" : undefined}
										onClick={() => actions.selectProject(project.id)}
									>
										<span className="block truncate text-[13px] text-foreground">
											{project.title.trim() || t("projects.untitled")}
										</span>
										<span className="block text-[11px] text-muted-foreground">
											{t("projects.shotsCount", { count: project.shots.length })}
										</span>
									</button>
									<Button
										variant="ghost"
										size="icon-xs"
										aria-label={t("projects.delete")}
										title={t("projects.delete")}
										onClick={() => actions.deleteProject(project.id)}
									>
										<span className="icon-[solar--trash-bin-trash-linear] h-3.5 w-3.5" />
									</Button>
								</div>
							);
						})
					)}
				</aside>
				<main className="min-w-0 flex-1 overflow-y-auto">
					{!selected ? (
						<p className="rounded-xl border border-border/50 bg-card/40 px-3.5 py-3 text-[12px] text-muted-foreground">
							{t("editor.emptySelection")}
						</p>
					) : (
						<div className="flex flex-col gap-4">
							<section className="rounded-xl border border-border/50 bg-card/40 px-3.5 pt-3 pb-3">
								<label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
									{t("editor.titleLabel")}
									<Input
										className="h-8 text-[13px]"
										value={selected.title}
										onChange={(event) => actions.updateSelected({ title: event.target.value })}
									/>
								</label>
								<label className="mt-3 flex flex-col gap-1 text-[11px] text-muted-foreground">
									{t("editor.script")}
									<Textarea
										className="min-h-40 font-mono text-[12px]"
										value={selected.script}
										placeholder={t("editor.scriptPlaceholder")}
										onChange={(event) => actions.updateSelected({ script: event.target.value })}
									/>
								</label>
								<div className="mt-2 flex justify-end">
									<Button
										variant="outline"
										size="sm"
										disabled={!selected.script.trim()}
										onClick={() => actions.downloadText("script.md", selected.script)}
									>
										<span className="icon-[solar--download-linear] h-3.5 w-3.5" />
										{t("editor.exportScript")}
									</Button>
								</div>
							</section>

							<div className="flex items-center gap-2">
								<h2 className="min-w-0 flex-1 text-[13px] font-medium text-foreground">
									{t("shots.heading")}
									<span className="ml-2 text-[11px] font-normal text-muted-foreground">
										{t("projects.totalDuration", { seconds: model.totalDuration })}
									</span>
								</h2>
								<Button variant="outline" size="sm" onClick={actions.addShot}>
									<span className="icon-[solar--add-circle-linear] h-3.5 w-3.5" />
									{t("shots.add")}
								</Button>
							</div>
							{selected.shots.length === 0 ? (
								<p className="rounded-xl border border-border/50 bg-card/40 px-3.5 py-3 text-[12px] text-muted-foreground">
									{t("shots.empty")}
								</p>
							) : (
								selected.shots.map((shot, index) => (
									<ShotCard
										key={shot.id}
										shot={shot}
										index={index}
										isFirst={index === 0}
										isLast={index === selected.shots.length - 1}
										model={model}
									/>
								))
							)}

							<section className="rounded-xl border border-border/50 bg-card/40 px-3.5 pt-3 pb-3">
								<h3 className="text-[13px] font-medium text-foreground">{t("video.heading")}</h3>
								<p className="mt-1 text-[12px] text-muted-foreground">{t("video.hint")}</p>
								<div className="mt-2 flex flex-wrap gap-2">
									<Button variant="outline" size="sm" onClick={actions.openAgentSettings}>
										{t("video.openAgentSettings")}
									</Button>
									<Button variant="outline" size="sm" onClick={actions.openAicentos}>
										{t("video.openAicentos")}
									</Button>
								</div>
							</section>

							<h2 className="text-[13px] font-medium text-foreground">{t("export.heading")}</h2>
							<ExportBlock
								title={t("export.srt")}
								text={model.srt}
								emptyText={t("export.srtEmpty")}
								copyLabel={t("export.copySrt")}
								downloadLabel={t("export.downloadSrt")}
								copied={model.copiedKey === "srt"}
								onCopy={() => actions.copyText("srt", model.srt)}
								onDownload={() => actions.downloadText("subtitles.srt", model.srt)}
							/>
							<ExportBlock
								title={t("export.prompts")}
								text={model.promptsMarkdown}
								copyLabel={t("export.copyPrompts")}
								downloadLabel={t("export.downloadPrompts")}
								copied={model.copiedKey === "prompts"}
								onCopy={() => actions.copyText("prompts", model.promptsMarkdown)}
								onDownload={() => actions.downloadText("shot-prompts.md", model.promptsMarkdown)}
							/>
							<div>
								<ExportBlock
									title={t("export.build")}
									text={model.buildScript}
									copyLabel={t("export.copyBuild")}
									downloadLabel={t("export.downloadBuild")}
									copied={model.copiedKey === "build"}
									onCopy={() => actions.copyText("build", model.buildScript)}
									onDownload={() => actions.downloadText("build.sh", model.buildScript)}
								/>
								<p className="mt-2 text-[12px] text-muted-foreground">{t("export.buildHint")}</p>
							</div>
						</div>
					)}
				</main>
			</div>
		</div>
	);
}
