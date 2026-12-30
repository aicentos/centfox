import type { PluginPackagePreview } from "@preload/api";
import { i18n } from "@shared/i18n";
import { ipcErrorMessage } from "@shared/lib/ipc-error";
import { showToast } from "@shared/store/toast-atoms";
import { useEffect, useState } from "react";
import { usePluginI18n } from "../../plugins/runtime/plugin-i18n";
import { changeSet, initialPluginSetupDraft, type PluginSetupDraft } from "../lib/plugin-setup-draft";
import type { PluginChangeSet } from "../types";

export type PluginPackageInstallState =
	| { status: "reading" }
	| { status: "failed"; reason: string }
	| { status: "blocked"; blocked: NonNullable<PluginPackagePreview["blocked"]> }
	| {
			status: "ready";
			preview: PluginPackagePreview;
			permissionChanges?: PluginChangeSet<PluginPackagePreview["permissions"][number]>;
			commandChanges?: PluginChangeSet<string>;
			draft: PluginSetupDraft;
	  };

export interface PluginPackageSource {
	path: string;
	/** 身份行里说明来源的几项；缺省显示文件名。 */
	details?: readonly string[];
	/** 对来源了解得更具体时，替换通用的信任提示。 */
	trustNotice?: string;
	/** 只负责写入，授权由舞台随后提交。 */
	install: (preview: PluginPackagePreview) => Promise<void>;
	onClose: (installed: boolean) => void;
}

	const resolveText = usePluginI18n();
	const [state, setState] = useState<PluginPackageInstallState>({ status: "reading" });
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let active = true;
		window.centfox.plugins.previewPackage(path).then(
			(preview) => active && setState(toState(preview)),
			(reason: unknown) => active && setState({ status: "failed", reason: ipcErrorMessage(reason) }),
		);
		return () => {
			active = false;
		};
	}, [path]);

=======
	const close = useCallback(() => finish(path), [finish, path]);

>>>>>>> d763f633b1 (feat(desktop): 对齐桌面端会话、工作树与插件能力)
	const preview = state.status === "ready" ? state.preview : undefined;
	const resolvedName = preview ? resolveText(preview, preview.name) : "";
	// 语言包里查不到时会得到裸 key，不如显示插件标识。
	const displayName = preview && preview.name === `%${resolvedName}%` ? preview.id : resolvedName;

	const install = async (): Promise<void> => {
		if (state.status !== "ready" || submitting) return;
		const { draft, preview: confirmed } = state;
		setSubmitting(true);
		setError(null);
		try {
<<<<<<< HEAD
			await installPackage(confirmed);
			await window.centfox.plugins.applySetup(confirmed.id, draft);
			showToast({
				variant: "success",
				message: i18n.t(
					draft.enabled ? "abilities:plugin.package.installed" : "abilities:plugin.package.installedDisabled",
					{ name: displayName, version: confirmed.version },
				),
			});
			onClose(true);
		} catch (reason) {
			setError(ipcErrorMessage(reason));
			setSubmitting(false);
		}
	};

	return {
		state,
		displayName,
		submitting,
		error,
		setDraft: (draft) => setState((current) => (current.status === "ready" ? { ...current, draft } : current)),
		install,
		close: () => onClose(false),
	};
}
