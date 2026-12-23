import type { JSX, ReactNode } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@centfox-org/ui";
import { SettingSection, type SettingSectionMeta } from "./SettingChrome";

export interface SpacesSettingsFeatureView {
	readonly icon: string;
	readonly title: string;
	readonly description: string;
}

export interface SpacesSettingsSpaceView {
	readonly id: string;
	readonly name: string;
	readonly icon: ReactNode;
}

export interface SpacesSettingsViewLabels {
	readonly subtitle: string;
	readonly featuresTitle: string;
	readonly close: string;
	readonly edit: (name: string) => string;
	readonly remove: (name: string) => string;
	readonly main: SpacesSettingsSpaceView;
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

const DRAG_TYPE = "application/x-centfox-space";

function SpaceIconBadge({ icon }: { icon: ReactNode }): JSX.Element {
	return (
		<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
			{icon}
		</span>
	);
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
			<SettingSection section={section}>
				<div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
					<SpaceIconBadge icon={labels.main.icon} />
					<div className="min-w-0 flex-1 text-[13px] font-medium text-foreground">{labels.main.name}</div>
				</div>
				{spaces.map((space) => (
					<div
						key={space.id}
						className="flex items-center gap-2 border-b border-border px-5 py-3 last:border-b-0"
						draggable
						onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, space.id)}
						onDragOver={(event) => event.preventDefault()}
						onDrop={(event) => {
							event.preventDefault();
							const source = event.dataTransfer.getData(DRAG_TYPE);
							if (source && source !== space.id) onReorder(source, space.id);
						}}
					>
						<span
							aria-hidden="true"
							className="icon-[solar--grip-vertical-linear] size-4 shrink-0 cursor-grab text-muted-foreground/60"
						/>
						<SpaceIconBadge icon={space.icon} />
						<div className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{space.name}</div>
						<div className="flex shrink-0 items-center gap-0.5">
							<Button variant="ghost" size="sm" aria-label={labels.edit(space.name)} onClick={() => onEdit(space.id)}>
								<span aria-hidden="true" className="icon-[solar--pen-linear] size-4" />
							</Button>
							<Button
								variant="ghost"
								size="sm"
								aria-label={labels.remove(space.name)}
								onClick={() => onRemove(space.id)}
							>
								<span aria-hidden="true" className="icon-[solar--trash-bin-trash-linear] size-4" />
							</Button>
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
