import { useState, type FormEvent } from "react";
import { Globe } from "lucide-react";
import type { MessageKey } from "../lib/i18n";
import { claimInviteCode, claimPastedText, deviceFromInvite, PairingError } from "../lib/pairing";
import type { PairedDevice } from "../lib/storage";

interface PairingViewProps {
	readonly t: Record<MessageKey, string>;
	readonly onPaired: (device: PairedDevice) => void;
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

export function PairingView({ t, onPaired }: PairingViewProps) {
	const [mode, setMode] = useState<"code" | "paste">("code");
	const [code, setCode] = useState("");
	const [password, setPassword] = useState("");
	const [pasted, setPasted] = useState("");
	const [remember, setRemember] = useState(true);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | undefined>();

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError(undefined);
		try {
			const invite =
				mode === "code"
					? await claimInviteCode({ code, password })
					: await claimPastedText({ text: pasted });
			onPaired(deviceFromInvite(invite, { remember }));
		} catch (caught) {
			const key = caught instanceof PairingError ? ERROR_KEYS[caught.code] : undefined;
			setError(key ? t[key] : t.errGeneric);
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="pairing">
			<div className="pairing-card">
				<div className="brand">
					<img src="/favicon-32.png" alt="" width={36} height={36} />
					<div>
						<h1>{t.appName}</h1>
						<p>{t.tagline}</p>
					</div>
				</div>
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
		</main>
	);
}
