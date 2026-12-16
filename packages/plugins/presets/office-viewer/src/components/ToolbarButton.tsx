import { PluginPreviewToolbarButton } from "@centfox-org/plugin-sdk";
import type { JSX } from "react";

interface ToolbarButtonProps {
	label: string;
	onClick: () => void;
	disabled?: boolean;
	title?: string;
	active?: boolean;
}

/** SDK 共享工具栏按钮的本地转发（胶囊形、hover/active 与其它预览插件一致）。 */
export function ToolbarButton({ label, onClick, disabled, title, active }: ToolbarButtonProps): JSX.Element {
	return (
		<PluginPreviewToolbarButton label={label} onClick={onClick} disabled={disabled} title={title} active={active} />
	);
}
