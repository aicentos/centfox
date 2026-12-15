import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, FolderOpen, Globe, MessageSquare, Monitor, Paperclip } from "lucide-react";
import type { MessageKey } from "../lib/i18n";
import {
	claimInviteCode,
	claimPastedText,
	deviceFromInvite,
	PairingError,
	type PairHashParams,
} from "../lib/pairing";
import type { PairedDevice } from "../lib/storage";

interface PairingViewProps {
	readonly t: Record<MessageKey, string>;
	readonly onPaired: (device: PairedDevice) => void;
	/** 桌面一键授权链接带入的连接码+密码：预填并自动发起配对。 */
	readonly initialPair?: PairHashParams;
}

const ERROR_KEYS: Record<string, MessageKey> = {
	invalid_code: "errInvalidCode",
	invalid_password: "errInvalidPassword",
	mailbox_not_found: "errMailboxNotFound",
	mailbox_unreadable: "errMailboxUnreadable",
	wrong_password: "errWrongPassword",
	invalid_uri: "errInvalidUri",
	network: "errNetwork",
};

export function PairingView({ t, onPaired, initialPair }: PairingViewProps) {
	const [mode, setMode] = useState<"code" | "paste">("code");
	const [code, setCode] = useState(initialPair?.code ?? "");
	const [password, setPassword] = useState(initialPair?.password ?? "");
	const [pasted, setPasted] = useState("");
	const [remember, setRemember] = useState(true);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | undefined>();

	const busyRef = useRef(false);
	// 旧邀请领取中又来新链接：先记下，当前请求结束后立刻领新的，
	// 不能让新邀请被 busy 吞掉、表单停在已过期的旧码上。
	const pendingPairRef = useRef<PairHashParams | undefined>(undefined);

	async function claim(claimInvite: () => ReturnType<typeof claimInviteCode>) {
		if (busyRef.current) return;
		busyRef.current = true;
		setBusy(true);
		setError(undefined);
		try {
			const invite = await claimInvite();
			onPaired(deviceFromInvite(invite, { remember }));
		} catch (caught) {
			const key = caught instanceof PairingError ? ERROR_KEYS[caught.code] : undefined;
			setError(key ? t[key] : t.errGeneric);
		} finally {
			busyRef.current = false;
			setBusy(false);
			const pending = pendingPairRef.current;
			pendingPairRef.current = undefined;
			if (pending) void claim(() => claimInviteCode(pending));
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		await claim(() =>
			mode === "code" ? claimInviteCode({ code, password }) : claimPastedText({ text: pasted }),
		);
	}

	const autoSubmittedKey = useRef<string | undefined>(undefined);
	useEffect(() => {
		if (!initialPair) return;
		const key = `${initialPair.code}:${initialPair.password}`;
		if (autoSubmittedKey.current === key) return;
		autoSubmittedKey.current = key;
		// 新邀请覆盖表单旧值与旧错误并自动领取；同一邀请只自动领一次，
		// 失败后表单预填新码，用户可改后手动重试。
		setMode("code");
		setCode(initialPair.code);
		setPassword(initialPair.password);
		setError(undefined);
		if (busyRef.current) {
			pendingPairRef.current = initialPair;
		} else {
			void claim(() => claimInviteCode(initialPair));
		}
		// claim 读的是当次渲染的 remember/t；新邀请到达时以最新渲染为准即可。
	}, [initialPair]);

	const steps = [
		{ title: t.pairStep1Title, body: t.pairStep1Body },
		{ title: t.pairStep2Title, body: t.pairStep2Body },
		{ title: t.pairStep3Title, body: t.pairStep3Body },
	];
	const features = [
		{ icon: MessageSquare, title: t.pairFeatureSessions, body: t.pairFeatureSessionsBody },
		{ icon: FolderOpen, title: t.pairFeatureFiles, body: t.pairFeatureFilesBody },
		{ icon: Monitor, title: t.pairFeatureDesktop, body: t.pairFeatureDesktopBody },
		{ icon: Paperclip, title: t.pairFeatureAttach, body: t.pairFeatureAttachBody },
	];
	const links = [
		{ href: "https://centfox.aicentos.com/", label: t.pairLinkSite },
		{ href: "https://centfox.aicentos.com/docs/", label: t.pairLinkDocs },
		{ href: "https://centfox.aicentos.com/download", label: t.pairLinkDownload },
	];

	return (
		<main className="pairing">
			<div className="pairing-layout">
				<section className="pairing-hero">
					<div className="brand">
						<img src="/icon-192.png" alt="" width={52} height={52} />
						<div>
							<h1>{t.appName}</h1>
							<p>{t.tagline}</p>
						</div>
					</div>
					<p className="pairing-slogan">{t.pairSlogan}</p>
					<p className="pairing-lead">{t.pairHeroLead}</p>
					<ol className="pairing-steps">
						{steps.map((step, index) => (
							<li key={step.title}>
								<span className="pairing-step-num" aria-hidden>
									{index + 1}
								</span>
								<span>
									<strong>{step.title}</strong>
									<small>{step.body}</small>
								</span>
							</li>
						))}
					</ol>
					<ul className="pairing-features">
						{features.map((feature) => (
							<li key={feature.title}>
								<feature.icon size={18} aria-hidden />
								<span>
									<strong>{feature.title}</strong>
									<small>{feature.body}</small>
								</span>
							</li>
						))}
					</ul>
					<nav className="pairing-links" aria-label={t.appName}>
						{links.map((link) => (
							<a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
								{link.label}
								<ArrowUpRight size={14} aria-hidden />
							</a>
						))}
					</nav>
				</section>
				<div className="pairing-card">
					<h2>{t.pairTitle}</h2>
					<p className="muted">{t.pairIntro}</p>
					<form onSubmit={submit}>
						{mode === "code" ? (
							<>
								<label>
									<span>{t.pairCodeLabel}</span>
									<input
										value={code}
										onChange={(event) => setCode(event.target.value.toUpperCase())}
										placeholder={t.pairCodePlaceholder}
										autoComplete="one-time-code"
										autoCapitalize="characters"
										spellCheck={false}
										required
									/>
								</label>
								<label>
									<span>{t.pairPasswordLabel}</span>
									<input
										value={password}
										onChange={(event) => setPassword(event.target.value.replace(/\D/g, "").slice(0, 6))}
										placeholder={t.pairPasswordPlaceholder}
										inputMode="numeric"
										autoComplete="one-time-code"
										required
									/>
								</label>
							</>
						) : (
							<label>
								<span>{t.pairPasteLabel}</span>
								<textarea
									value={pasted}
									onChange={(event) => setPasted(event.target.value)}
									placeholder={t.pairPastePlaceholder}
									rows={4}
									spellCheck={false}
									required
								/>
							</label>
						)}
						<label className="remember">
							<input
								type="checkbox"
								checked={remember}
								onChange={(event) => setRemember(event.target.checked)}
							/>
							<span>
								{t.pairRemember}
								<small>{t.pairRememberHint}</small>
							</span>
						</label>
						{error ? (
							<p className="error" role="alert">
								{error}
							</p>
						) : null}
						<button type="submit" className="primary" disabled={busy}>
							{busy ? t.pairing : t.pairSubmit}
						</button>
						<button
							type="button"
							className="ghost"
							onClick={() => {
								setMode(mode === "code" ? "paste" : "code");
								setError(undefined);
							}}
						>
							{mode === "code" ? t.pairPasteToggle : t.pairCodeToggle}
						</button>
					</form>
					<p className="muted small">
						<Globe size={14} aria-hidden /> {t.pairRelayNote}
					</p>
				</div>
			</div>
		</main>
	);
}
