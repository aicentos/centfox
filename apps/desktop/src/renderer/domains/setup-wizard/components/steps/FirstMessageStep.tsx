import { newSessionTarget } from "@shared/app-shell/new-session-route";
import { Button } from "@shared/components/ui/button";
import { Textarea } from "@shared/components/ui/textarea";
import { defaultConversationCwdAtom } from "@shared/store/atoms";
import { prefillNewSessionInputDraft } from "@shared/store/session-input-draft";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";

const STARTER_KEYS = ["starter1", "starter2", "starter3"] as const;

/**
 * 首条消息：示例或自写一句，预填到新会话输入框并跳转，由用户确认后发送
 * （与存储清理等既有预填入口同一模式，不在引导里擅自发起计费请求）。
 */
export function FirstMessageStep({ onComplete }: { onComplete: () => void }): JSX.Element {
	const { t } = useTranslation("common");
	const navigate = useNavigate();
	const defaultConversationCwd = useAtomValue(defaultConversationCwdAtom);
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);

	const goSend = async () => {
		const message = text.trim();
		if (!message || sending) return;
		setSending(true);
		try {
			let cwd = defaultConversationCwd;
			if (!cwd) {
				const config = await window.centfox.config.get();
				cwd = config.defaultConversationCwd ?? "";
			}
			if (cwd) {
				prefillNewSessionInputDraft(cwd, message);
				void navigate(newSessionTarget(cwd));
			}
		} catch {
			// 拿不到默认目录时仍结束引导，用户可在主界面新建会话。
		} finally {
			onComplete();
		}
	};

	return (
		<div className="flex w-full flex-col gap-4 text-left">
			<div>
				<h2 className="text-[20px] font-bold text-foreground">{t("setupWizard.firstMessage.title")}</h2>
				<p className="mt-1 text-[13px] text-muted-foreground">{t("setupWizard.firstMessage.subtitle")}</p>
			</div>
			<div className="flex flex-wrap gap-2">
				{STARTER_KEYS.map((key) => {
					const starter = t(`setupWizard.firstMessage.${key}`);
					return (
						<button
							key={key}
							type="button"
							onClick={() => setText(starter)}
							className="rounded-full border border-border/50 bg-card/40 px-3 py-1.5 text-[12px] text-muted-foreground transition-colors duration-200 hover:border-primary/40 hover:text-foreground"
						>
							{starter}
						</button>
					);
				})}
			</div>
			<Textarea
				value={text}
				onChange={(event) => setText(event.target.value)}
				placeholder={t("setupWizard.firstMessage.placeholder")}
				aria-label={t("setupWizard.firstMessage.title")}
				rows={3}
			/>
			<div>
				<Button type="button" disabled={!text.trim() || sending} onClick={() => void goSend()} className="gap-1.5">
					{t("setupWizard.firstMessage.send")}
					<span aria-hidden className="icon-[solar--plain-linear] h-3.5 w-3.5" />
				</Button>
			</div>
		</div>
	);
}
