import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { messages } from "./lib/i18n";
import { AppStore } from "./lib/store";
import { consumePairHash, type PairHashParams } from "./lib/pairing";
import { loadLang, saveLang, type Lang } from "./lib/storage";
import { PairingView } from "./components/PairingView";
import { SessionView } from "./components/SessionView";
import { Sidebar } from "./components/Sidebar";

export function App() {
	const store = useMemo(() => new AppStore(), []);
	const state = useSyncExternalStore(store.subscribe, store.getState);
	const [lang, setLang] = useState<Lang>(() => loadLang());
	const [confirmUnpair, setConfirmUnpair] = useState(false);
	// 一键授权链接：启动即领取 fragment 参数并清除 hash，凭据不留地址栏/历史。
	const [linkPair, setLinkPair] = useState<PairHashParams | undefined>(() => consumePairHash());
	const [confirmLinkPair, setConfirmLinkPair] = useState(false);
	const t = messages(lang);

	useEffect(() => {
		store.init();
		// 回到前台/网络恢复立刻重连，不等退避（休眠唤醒后 socket 常半开）。
		const wake = () => {
			if (document.visibilityState === "visible") store.reconnectNow();
		};
		document.addEventListener("visibilitychange", wake);
		window.addEventListener("online", wake);
		return () => {
			document.removeEventListener("visibilitychange", wake);
			window.removeEventListener("online", wake);
		};
	}, [store]);

	useEffect(() => {
		// 已配对时打开授权链接不静默覆盖，先确认再解除旧配对走新领取。
		if (linkPair && state.device) setConfirmLinkPair(true);
	}, [linkPair, state.device]);

	useEffect(() => {
		document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
		saveLang(lang);
	}, [lang]);

	if (!state.device) {
		return (
			<>
				<button
					type="button"
					className="lang-toggle"
					onClick={() => setLang(lang === "zh" ? "en" : "zh")}
				>
					{t.langToggle}
				</button>
				<PairingView t={t} initialPair={linkPair} onPaired={(device) => store.pair(device)} />
			</>
		);
	}

	return (
		<div className="layout">
			<Sidebar
				t={t}
				state={state}
				onSelect={(sessionId) => void store.openSession(sessionId)}
				onCreate={() => void store.createSession().catch(() => undefined)}
				onReconnect={() => store.reconnectNow()}
				onTakeoverTab={() => store.takeoverTab()}
				onUnpair={() => setConfirmUnpair(true)}
			/>
			<SessionView t={t} state={state} store={store} />
			<button type="button" className="lang-toggle" onClick={() => setLang(lang === "zh" ? "en" : "zh")}>
				{t.langToggle}
			</button>
			{state.notice ? (
				<div className="notice" role="alert">
					<span>
						{t.actionFailed}: {state.notice}
					</span>
					<button type="button" className="ghost" onClick={() => store.dismissNotice()}>
						{t.cancel}
					</button>
				</div>
			) : null}
			{confirmUnpair ? (
				<div className="modal-backdrop" role="presentation">
					<div className="modal" role="alertdialog" aria-modal="true" aria-label={t.unpair}>
						<strong>{t.unpair}</strong>
						<p className="muted">{t.unpairConfirm}</p>
						<div className="modal-actions">
							<button type="button" className="ghost" onClick={() => setConfirmUnpair(false)}>
								{t.cancel}
							</button>
							<button
								type="button"
								className="primary danger-bg"
								onClick={() => {
									setConfirmUnpair(false);
									store.unpair();
								}}
							>
								{t.confirm}
							</button>
						</div>
					</div>
				</div>
			) : null}
			{confirmLinkPair ? (
				<div className="modal-backdrop" role="presentation">
					<div className="modal" role="alertdialog" aria-modal="true" aria-label={t.linkPairTitle}>
						<strong>{t.linkPairTitle}</strong>
						<p className="muted">{t.linkPairConfirm}</p>
						<div className="modal-actions">
							<button
								type="button"
								className="ghost"
								onClick={() => {
									setConfirmLinkPair(false);
									setLinkPair(undefined);
								}}
							>
								{t.cancel}
							</button>
							<button
								type="button"
								className="primary"
								onClick={() => {
									setConfirmLinkPair(false);
									store.unpair();
								}}
							>
								{t.confirm}
							</button>
						</div>
					</div>
				</div>
			) : null}
		</div>
	);
}
