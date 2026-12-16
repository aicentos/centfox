import { PluginPreviewToolbarButton } from "@centfox-org/plugin-sdk";
import type { JSX } from "react";

interface ToolbarButtonProps {
	/** Text label (used when `icon` is not set). */
	label?: string;
	/** Iconify class, e.g. `icon-[mdi--magnify-plus-outline]`. */
	icon?: string;
	onClick: () => void;
	disabled?: boolean;
	title?: string;
	active?: boolean;
}

/** SDK 共享工具栏按钮的本地转发（胶囊形、hover/active 与其它预览插件一致）。 */
export function ToolbarButton({ label, icon, onClick, disabled, title, active }: ToolbarButtonProps): JSX.Element {
	return (
		<PluginPreviewToolbarButton
			label={label}
			icon={icon ? <span className={`${icon} h-4 w-4`} aria-hidden /> : undefined}
			onClick={onClick}
			disabled={disabled}
			title={title}
			active={active}
		/>
	);
}
