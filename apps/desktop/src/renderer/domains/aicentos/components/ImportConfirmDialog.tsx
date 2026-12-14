import { Button } from "@shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@shared/components/ui/dialog";
import { useTranslation } from "react-i18next";
import type { ProtocolSelection } from "../services/import-protocol";

export interface ImportConfirmDialogProps {
	/** 待确认导入的 token 信息；null 时对话框关闭。 */
	pending: { name: string; maskedKey: string; selection: ProtocolSelection } | null;
	onToggleProtocol: (protocol: keyof ProtocolSelection, checked: boolean) => void;
	onConfirm: () => void;
	onCancel: () => void;
}

const PROTOCOLS = [
	{ key: "claude", labelKey: "import.protocolClaude", baseUrl: "https://aicentos.com" },
	{ key: "openai", labelKey: "import.protocolOpenai", baseUrl: "https://aicentos.com/v1" },
] as const satisfies readonly { key: keyof ProtocolSelection; labelKey: string; baseUrl: string }[];

/**
 * 导入确认框：明示将**新增**配置（不覆盖已有），并让用户选端点协议
 * （默认两种都选；只选一种就只拉/只建那种）。全局确认框只支持单个复选框，
 * 故用 aicentos 领域自有 dialog，不改全局机制。
 */
export function ImportConfirmDialog({ pending, onToggleProtocol, onConfirm, onCancel }: ImportConfirmDialogProps): JSX.Element {
	const { t } = useTranslation("aicentos");
	const noneSelected = pending !== null && !pending.selection.claude && !pending.selection.openai;
	return (
		<Dialog
			open={pending !== null}
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
		>
			<DialogContent showCloseButton={false} className="sm:max-w-[420px]">
				<DialogTitle className="text-[15px] font-semibold">{t("import.confirmTitle")}</DialogTitle>
				<DialogDescription className="text-[13px] leading-relaxed">
					{pending ? t("import.confirmMessage", { name: pending.name, key: pending.maskedKey }) : ""}
				</DialogDescription>
				<fieldset className="flex flex-col gap-2">
					<legend className="mb-1 text-[12px] text-muted-foreground">{t("import.protocolHint")}</legend>
					{PROTOCOLS.map((protocol) => (
						<label
							key={protocol.key}
							className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border/60 px-3 py-2 text-[13px] hover:bg-muted/60"
						>
							<input
								type="checkbox"
								className="h-4 w-4 shrink-0 accent-[#2f6bff]"
								checked={pending?.selection[protocol.key] ?? false}
								onChange={(event) => onToggleProtocol(protocol.key, event.target.checked)}
							/>
							<span className="font-medium">{t(protocol.labelKey)}</span>
							<span className="truncate text-[12px] text-muted-foreground">{protocol.baseUrl}</span>
						</label>
					))}
				</fieldset>
				<div className="flex justify-end gap-2 pt-1">
					<Button variant="outline" size="sm" onClick={onCancel}>
						{t("import.cancel")}
					</Button>
					<Button size="sm" disabled={noneSelected} onClick={onConfirm}>
						{t("import.confirm")}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
