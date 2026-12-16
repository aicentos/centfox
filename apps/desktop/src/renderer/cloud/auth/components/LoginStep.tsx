import { authTokenAtom, authUserAtom } from "@shared/store/atoms";
import { Button, Spin } from "@centfox-org/ui";
import { useAtomValue } from "jotai";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useOAuthLogin } from "../hooks/useOAuthLogin";

interface LoginStepProps {
	/** 授权成功后步进到下一步，不展示成功态。 */
	onSuccess: () => void;
}

export function LoginStep({ onSuccess }: LoginStepProps): JSX.Element {
	const { t } = useTranslation("common");
	const token = useAtomValue(authTokenAtom);
	const user = useAtomValue(authUserAtom);
	const { phase, error, start, reopen } = useOAuthLogin();
	const advancedRef = useRef(false);
	// 挂载时已带 token（此前已登录、或从下一步点「上一步」回来）：停在本步展示
	// 已登录态，由用户点「下一步」继续；只有在本步完成登录才自动前进，
	// 否则回退到本步会被立刻弹回下一步。
	const enteredSignedInRef = useRef(Boolean(token));
	const signedIn = Boolean(token) && enteredSignedInRef.current;

	useEffect(() => {
		if (!token || enteredSignedInRef.current || advancedRef.current) return;
		advancedRef.current = true;
		onSuccess();
	}, [token, onSuccess]);

	const waiting = phase === "waiting" && !signedIn;
	const signedInName = user?.nickname || user?.username || t("setupWizard.login.signedInFallback");

	return (
		<div className="mx-auto flex w-full max-w-[340px] flex-col gap-5">
			<div className="text-center">
				<div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-border/50 bg-card/40">
					{waiting ? (
						<Spin size="md" className="text-primary" />
					) : (
						<span className="icon-[solar--user-circle-linear] h-6 w-6 text-primary" />
					)}
				</div>
				<h2 className="text-[15px] font-semibold text-foreground">
					{signedIn
						? t("setupWizard.login.signedInTitle")
						: waiting
							? t("login.waitingTitle")
							: t("setupWizard.login.title")}
				</h2>
				<p className="mt-1 text-[12px] text-muted-foreground">
					{signedIn
						? t("setupWizard.login.signedInDesc", { name: signedInName })
						: waiting
							? t("login.waitingHint")
							: t("setupWizard.login.subtitle")}
				</p>
			</div>

			<AnimatePresence>
				{error && (
					<motion.p
						initial={{ opacity: 0, y: -4 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -4 }}
						className="flex items-center justify-center gap-1.5 text-[12px] text-destructive"
					>
						<span className="icon-[solar--danger-circle-linear] h-3.5 w-3.5" />
						{error}
					</motion.p>
				)}
			</AnimatePresence>

			{signedIn ? null : waiting ? (
				<Button variant="outline" className="h-10 w-full rounded-lg text-[13px]" onClick={reopen}>
					<span className="flex items-center gap-2">
						<span className="icon-[solar--square-top-down-linear] h-4 w-4" />
						{t("login.reopen")}
					</span>
				</Button>
			) : (
				<Button className="h-10 w-full rounded-lg text-[13px]" onClick={start}>
					<span className="flex items-center gap-2">
						<span className="icon-[solar--login-2-linear] h-4 w-4" />
						{t("login.oauthButton")}
					</span>
				</Button>
			)}

			{!signedIn && (
				<p className="text-center text-[11px] text-muted-foreground/70">{t("setupWizard.login.optionalHint")}</p>
			)}
		</div>
	);
}
