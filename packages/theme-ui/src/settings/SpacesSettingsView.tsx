import { Dialog } from "radix-ui";
import type { JSX } from "react";
import { ButtonGroup, ButtonGroupItem, cn } from "@centfox-org/ui";
import { StageDialogContent } from "../shared/StageDialogContent";
import { SettingSection, settingRowDividerClass, type SettingSectionMeta } from "./SettingChrome";

export interface SpacesSettingsFeatureView {
	readonly icon: string;
	readonly title: string;
	readonly description: string;
}

export interface SpacesSettingsSpaceView {
	readonly id: string;
	readonly name: string;
}

export interface SpacesSettingsViewLabels {
	readonly subtitle: string;
	readonly featuresTitle: string;
	readonly close: string;
	readonly edit: (name: string) => string;
	readonly remove: (name: string) => string;
	/** 主工作空间固定存在，只有名称，没有移动、编辑和移除动作。 */
	readonly main: SpacesSettingsViewItem;
}

export interface SpacesSettingsViewProps {
	readonly section: SettingSectionMeta;
	readonly features: readonly SpacesSettingsFeatureView[];
	readonly guideOpen: boolean;
	readonly onGuideOpenChange: (open: boolean) => void;
	readonly labels: SpacesSettingsViewLabels;
	readonly spaces: readonly SpacesSettingsSpaceView[];
	readonly onEdit: (id: string) => void;
	readonly onRemove: (id: string) => void;
	readonly onReorder: (sourceId: string, targetId: string) => void;
}

/**
 * 设置 → 工作空间的纯视图：主空间固定首行，自定义空间可拖拽换位、编辑与移除；
 * 使用说明收进页头打开的教程舞台，不占列表上方的位置。
 */
export function SpacesSettingsView({
	section,
	features,
	guideOpen,
	onGuideOpenChange,
	labels,
	spaces,
	onEdit,
	onRemove,
	onReorder,
}: SpacesSettingsViewProps): JSX.Element {
	return (
		<>
			<Dialog.Root open={guideOpen} onOpenChange={onGuideOpenChange}>
				<StageDialogContent
					closeLabel={labels.close}
					onOpenAutoFocus={(event) => event.preventDefault()}
					artwork={
						// 和智能体/项目选择同一套舞台语言：左列一张张独立卡片，右列讲这是什么。
						<ul className="flex w-[min(420px,calc(100vw-64px))] flex-col gap-2 p-1.5">
							{features.map((feature) => (
								<li key={feature.title} className="flex items-start gap-3 rounded-xl bg-muted px-4 py-3.5 dark:bg-card">
									<span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
										<span aria-hidden="true" className={cn(feature.icon, "size-5")} />
									</span>
									<div className="min-w-0 flex-1 pt-0.5">
										<div className="text-[13px] font-medium text-foreground">{feature.title}</div>
										<p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
											{feature.description}
										</p>
									</div>
								</li>
							))}
						</ul>
					}
				>
					<Dialog.Title className="text-[20px] font-semibold text-foreground">{labels.featuresTitle}</Dialog.Title>
					<Dialog.Description className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
						{labels.subtitle}
					</Dialog.Description>
				</StageDialogContent>
			</Dialog.Root>

			<div className="mx-auto w-full max-w-[680px] px-8 pt-2 pb-4">
				<SettingSection section={section} title={null}>
					<div className={cn("relative flex items-center gap-2 py-3.5 pr-4 pl-10", settingRowDividerClass)}>
						<div className="min-w-0 flex-1 text-[13px] font-medium text-foreground">{labels.main.name}</div>
					</div>
					{spaces.map((space) => (
						<div
							key={space.id}
							className={cn("relative flex items-center gap-2 px-4 py-3", settingRowDividerClass)}
							draggable
							onDragStart={(event) => event.dataTransfer.setData("application/x-vetta-space", space.id)}
							onDragOver={(event) => event.preventDefault()}
							onDrop={(event) => {
								event.preventDefault();
								onReorder(event.dataTransfer.getData("application/x-vetta-space"), space.id);
							}}
						>
							<span
								aria-hidden="true"
								className="icon-[tabler--grip-vertical] size-4 shrink-0 cursor-grab text-muted-foreground/60"
							/>
							<div className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{space.name}</div>
							<ButtonGroup blur={false} shape="square" variant="flat">
								<ButtonGroupItem
									title={labels.edit(space.name)}
									aria-label={labels.edit(space.name)}
									icon={<span className="icon-[solar--pen-2-linear] size-3.5" aria-hidden="true" />}
									onClick={() => onEdit(space.id)}
								/>
								<ButtonGroupItem
									title={labels.remove(space.name)}
									aria-label={labels.remove(space.name)}
									icon={
										<span
											className="icon-[solar--trash-bin-minimalistic-linear] size-3.5"
											aria-hidden="true"
										/>
									}
									className="hover:text-destructive"
									onClick={() => onRemove(space.id)}
								/>
							</ButtonGroup>
						</div>
					</div>
				))}
			</SettingSection>
			<Dialog open={guideOpen} onOpenChange={onGuideOpenChange}>
				<DialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>{labels.featuresTitle}</DialogTitle>
						<DialogDescription>{labels.subtitle}</DialogDescription>
					</DialogHeader>
					<ul className="grid gap-3">
						{features.map((feature) => (
							<li key={feature.title} className="flex items-start gap-3">
								<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
									<span aria-hidden="true" className={`${feature.icon} h-4 w-4`} />
								</span>
								<div className="min-w-0 flex-1">
									<div className="text-[13px] font-medium text-foreground">{feature.title}</div>
									<p className="mt-0.5 text-[12px] text-muted-foreground">{feature.description}</p>
								</div>
							</li>
						))}
					</ul>
					<DialogFooter>
						<Button variant="ghost" type="button" onClick={() => onGuideOpenChange(false)}>
							{labels.close}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
