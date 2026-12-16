import type { ContextMenuNode } from "@centfox-org/theme-ui/shared";
import type { SessionContextMenuSession } from "@shared/store/atoms";
import { showToast } from "@shared/store/toast-atoms";
import { useTranslation } from "react-i18next";
import { SessionContextMenuView } from "@centfox-org/theme-ui/project/SessionContextMenuView";
import { useMoveSpaceMenu } from "../hooks/useMoveSpaceMenu";
import { createPortal } from "react-dom";
import { useSessionContextMenuModel } from "../hooks/useSessionContextMenuModel";

interface SessionContextMenuProps {
	x: number;
	y: number;
	session: SessionContextMenuSession;
	allowMutations: boolean;
	canTag: boolean;
	/** 项目内会话跟着项目走，不给单独的「移动到空间」菜单。 */
	independent: boolean;
	onClose: () => void;
	onDelete: (session: SessionContextMenuSession) => void;
}

export function SessionContextMenu({
	x,
	y,
	session,
	allowMutations,
	canTag,
	independent,
	onClose,
	onDelete,
}: SessionContextMenuProps): JSX.Element {
	const model = useSessionContextMenuModel(session, allowMutations, canTag, onClose, onDelete);
	// 会话也能单独归到其它工作空间（团队会调用 teamSessionId，普通会话用文件路径）。
	// 但项目下的会话只能跟着项目走，单独搬过去它在新空间里也不会出现在任何项目下。
	const move = useMoveSpaceMenu(
		independent
			? { kind: "conversation", key: "teamSessionId" in session ? session.teamSessionId : session.path }
			: undefined,
		onClose,
	);
	const { t } = useTranslation("project");
	const exportItem: ContextMenuNode | undefined =
		"teamSessionId" in session
			? undefined
			: {
					kind: "submenu",
					id: "export-session",
					label: t("sessionExport.menu"),
					iconClassName: "icon-[solar--export-linear]",
					items: (["markdown", "json"] as const).map(
						(format): ContextMenuNode => ({
							kind: "item",
							id: `export-${format}`,
							label: format === "markdown" ? "Markdown" : "JSON",
							onSelect: () => {
								onClose();
								void window.centfox.session
									.exportSession(session.path, format)
									.then((result) => {
										if (result) {
											showToast({
												variant: "success",
												message: t("sessionExport.done", { count: result.messageCount, path: result.path }),
												durationMs: 8000,
											});
										}
									})
									.catch((error: unknown) =>
										showToast({
											variant: "error",
											message: t("sessionExport.failed", {
												message: error instanceof Error ? error.message : String(error),
											}),
										}),
									);
							},
						}),
					),
				};
	const items = [...(move ? [move] : []), ...(exportItem ? [exportItem] : [])];
	return createPortal(<SessionContextMenuView {...model} extraItems={items} x={x} y={y} />, document.body);
}
