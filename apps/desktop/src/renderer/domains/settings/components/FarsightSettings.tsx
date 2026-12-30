import { Button, Switch } from "@centfox-org/ui";
import { MotionSelect, SettingRow, SettingSection, SettingsPageShellView } from "@centfox-org/theme-ui/settings";
import { useNavigate } from "@tanstack/react-router";
import type { SpeechInputStatus } from "@preload/api";
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useState } from "react";
import { SETTINGS_SECTION } from "../registry";

type Mode = "drive" | "guide" | "dry-run";
type SttEngine = "stream" | "local" | "duplex";

interface FarsightPrefs {
	visionModel: string;
	mode: Mode;
	sttEngine: SttEngine;
	ttsOn: boolean;
	screenControl: boolean;
	duplex: boolean;
	collapsed: boolean;
	hidden: boolean;
}

const PREF_KEYS = {
	visionModel: "centfox.farsight.vision-model",
	mode: "centfox.farsight.mode",
	sttEngine: "centfox.farsight.stt-engine",
	ttsOn: "centfox.farsight.tts",
	screenControl: "centfox.farsight.screen-control",
	duplex: "centfox.farsight.duplex",
	collapsed: "centfox.farsight.collapsed",
	hidden: "centfox.farsight.hidden",
} as const;
const PREFS_EVENT = "centfox:farsight-prefs-changed";

function readPrefs(): FarsightPrefs {
	const get = (key: string): string | null => {
		try {
			return window.localStorage.getItem(key);
		} catch {
			return null;
		}
	};
	const bool = (key: string, fallback: boolean): boolean => (get(key) === null ? fallback : get(key) !== "0");
	const mode = get(PREF_KEYS.mode);
	const stt = get(PREF_KEYS.sttEngine);
	return {
		visionModel: get(PREF_KEYS.visionModel) || "builtin-local:qwen2.5-vl-7b",
		mode: mode === "guide" || mode === "dry-run" ? mode : "drive",
		sttEngine: stt === "local" || stt === "duplex" ? stt : "stream",
		ttsOn: bool(PREF_KEYS.ttsOn, true),
		screenControl: bool(PREF_KEYS.screenControl, true),
		duplex: bool(PREF_KEYS.duplex, false),
		collapsed: bool(PREF_KEYS.collapsed, true),
		hidden: bool(PREF_KEYS.hidden, false),
	};
}

function writePrefs(patch: Partial<FarsightPrefs>): void {
	const put = (key: string, value: string): void => {
		try {
			window.localStorage.setItem(key, value);
		} catch {
			// ignore
		}
	};
	if (patch.visionModel !== undefined) put(PREF_KEYS.visionModel, patch.visionModel);
	if (patch.mode !== undefined) put(PREF_KEYS.mode, patch.mode);
	if (patch.sttEngine !== undefined) put(PREF_KEYS.sttEngine, patch.sttEngine);
	if (patch.ttsOn !== undefined) put(PREF_KEYS.ttsOn, patch.ttsOn ? "1" : "0");
	if (patch.screenControl !== undefined) put(PREF_KEYS.screenControl, patch.screenControl ? "1" : "0");
	if (patch.duplex !== undefined) put(PREF_KEYS.duplex, patch.duplex ? "1" : "0");
	if (patch.collapsed !== undefined) put(PREF_KEYS.collapsed, patch.collapsed ? "1" : "0");
	if (patch.hidden !== undefined) put(PREF_KEYS.hidden, patch.hidden ? "1" : "0");
	const next = readPrefs();
	try {
		window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next }));
	} catch {
		// ignore
	}
}

interface PermissionState {
	microphone: "granted" | "denied" | "unknown";
	accessibility: "granted" | "denied" | "unknown";
	screenRecording: "granted" | "denied" | "unknown";
}

interface ModelEntry {
	id: string;
	name: string;
	roleKey: string;
	tierKey: string;
	downloadUrl?: string;
	filename?: string;
	healthUrl?: string;
}

const MODELS: ModelEntry[] = [
	{ id: "streaming-asr", name: "Zipformer Streaming ASR", roleKey: "farsight.models.role.streaming", tierKey: "farsight.models.tier.bundled" },
	{ id: "sensevoice", name: "SenseVoiceSmall", roleKey: "farsight.models.role.sensevoice", tierKey: "farsight.models.tier.recommended", healthUrl: "http://127.0.0.1:8081/" },
	{ id: "amphion-live", name: "AmphionLive", roleKey: "farsight.models.role.amphion", tierKey: "farsight.models.tier.flagship", healthUrl: "http://127.0.0.1:8769/healthz" },
	{
		id: "whisper-base",
		name: "Whisper Base",
		roleKey: "farsight.models.role.whisper",
		tierKey: "farsight.models.tier.fallback",
		downloadUrl: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
		filename: "ggml-base.bin",
	},
	{ id: "livekit-eou", name: "LiveKit Turn-Detector", roleKey: "farsight.models.role.eou", tierKey: "farsight.models.tier.pairing", healthUrl: "http://127.0.0.1:8085/" },
	{ id: "qwen2.5-vl-7b", name: "Qwen2.5-VL-7B-Instruct", roleKey: "farsight.models.role.vlm", tierKey: "farsight.models.tier.offline", healthUrl: "http://127.0.0.1:8086/v1/models" },
	{ id: "dexter-0.8b", name: "Dexter-1-0.8B", roleKey: "farsight.models.role.dexter", tierKey: "farsight.models.tier.advanced", healthUrl: "http://127.0.0.1:8084/" },
];

const MODEL_STATE_KEY = "centfox.farsight.model-downloads";

function readModelStates(): Record<string, string> {
	try {
		const raw = window.localStorage.getItem(MODEL_STATE_KEY);
		return raw ? (JSON.parse(raw) as Record<string, string>) : {};
	} catch {
		return {};
	}
}

function writeModelStates(states: Record<string, string>): void {
	try {
		window.localStorage.setItem(MODEL_STATE_KEY, JSON.stringify(states));
	} catch {
		// ignore
	}
}

function ChoiceRow<T extends string>({
	value,
	options,
	onChange,
}: {
	value: T;
	options: readonly { value: T; label: string }[];
	onChange: (value: T) => void;
}): JSX.Element {
	return (
		<div className="flex items-center gap-1 rounded-full bg-foreground/[0.06] p-0.5">
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={value === option.value}
					onClick={() => onChange(option.value)}
					className={`h-7 rounded-full px-3 text-[12px] font-medium transition-colors ${
						value === option.value
							? "bg-foreground/[0.1] text-foreground"
							: "text-foreground/80 hover:bg-foreground/[0.07]"
					}`}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }): JSX.Element {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			onClick={() => onChange(!checked)}
			className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-primary" : "bg-foreground/20"}`}
		>
			<span
				className={`absolute top-0.5 h-4 w-4 rounded-full bg-background transition-transform ${checked ? "translate-x-4" : "translate-x-0.5"}`}
			/>
		</button>
	);
}

export function FarsightSettings(): JSX.Element {
	const { t } = useTranslation("settings");
	const [ollamaModels, setOllamaModels] = useState<string[]>([]);
	const [mirrorMode, setMirrorMode] = useState<FarsightMirrorMode>(readFarsightMirrorMode);
	const [busyModel, setBusyModel] = useState<string | null>(null);

	const refreshPermissions = useCallback(async () => {
		try {
			const snapshot = await window.centfox.permissions.checkAll();
			setPermissions({
				microphone: snapshot.microphone ?? "unknown",
				accessibility: snapshot.accessibility,
				screenRecording: snapshot.screenRecording,
			});
		} catch {
			setPermissions({ microphone: "unknown", accessibility: "unknown", screenRecording: "unknown" });
		}
		try {
			const speech = window.centfox.speechInput;
			if (speech) setSpeechStatus(await speech.getStatus());
		} catch {
			// 语音输入在当前平台未编入时保持未知。
		}
	}, []);

	useEffect(() => {
		let cancelled = false;
		for (const model of MODELS) {
			if (!model.healthUrl) continue;
			void (async () => {
				let ok = false;
				try {
					const controller = new AbortController();
					const timer = window.setTimeout(() => controller.abort(), 800);
					try {
						const response = await fetch(model.healthUrl ?? "", { signal: controller.signal });
						ok = response.ok;
					} finally {
						window.clearTimeout(timer);
					}
				} catch {
					ok = false;
				}
				if (!cancelled) setHealth((prev) => ({ ...prev, [model.id]: ok }));
			})();
		}
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		let inFlight = false;
		const refresh = (): void => {
			if (inFlight) return;
			inFlight = true;
			void refreshPermissions().finally(() => {
				inFlight = false;
			});
		};
		refresh();
		const onFocus = (): void => refresh();
		const onVisibility = (): void => {
			if (document.visibilityState === "visible") refresh();
		};
		window.addEventListener("focus", onFocus);
	const permissionTone = (status: PermissionState["accessibility"]): string =>
		status === "granted" ? "text-emerald-400" : "text-amber-400";
	const speechLabel = (): string => {
		if (!speechStatus) return t("farsight.permission.speechUnknown");
		switch (speechStatus.phase) {
			case "ready":
				return t("farsight.permission.speechReady");
			case "loading":
			case "listening":
			case "stopping":
				return t("farsight.permission.speechLoading");
			case "unsupported":
				return t("farsight.permission.speechUnsupported");
			case "unavailable":
				return t("farsight.permission.speechUnavailable");
			default:
				return t("farsight.permission.speechError", { code: speechStatus.errorCode ?? "unknown" });
		}
	};
	const speechTone = (): string => {
		if (!speechStatus) return "text-muted-foreground";
		if (speechStatus.phase === "ready" || speechStatus.phase === "listening") return "text-emerald-400";
		if (speechStatus.phase === "loading" || speechStatus.phase === "stopping") return "text-amber-400";
		return "text-amber-400";
	};
	const modelStateTone = (state: string): string => {
		if (state === "downloaded") return "text-emerald-400";
		if (state === "failed") return "text-destructive";
		return "text-muted-foreground";
	};

	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-2">
			<SettingSection section={SETTINGS_SECTION["farsight-permissions"]}>
				<SettingRow title={t("farsight.permission.mic")} description={t("farsight.permission.micHint")}>
					<div className="flex items-center gap-2">
						<span className={`text-[12px] ${permissionTone(permissions.microphone)}`}>
							{permLabel(permissions.microphone)}
						</span>
						{permissions.microphone !== "granted" && (
							<Button
								type="button"
								variant="field"
								size="sm"
								onClick={() => void window.centfox.permissions.openPane("microphone")}
							>
								{t("farsight.permission.openMicrophone")}
							</Button>
						)}
					</div>
				</SettingRow>
import { Button, Switch } from "@centfox-org/ui";
import { MotionSelect, SettingRow, SettingSection, SettingsPageShellView } from "@centfox-org/theme-ui/settings";
import { useNavigate } from "@tanstack/react-router";
import type { SpeechInputStatus } from "@preload/api";
				</SettingRow>
			</SettingSection>

			<SettingSection section={SETTINGS_SECTION["farsight-brain"]}>
				<SettingRow title={t("farsight.brain.model")} description={t("farsight.brain.modelHint")}>
					<ChoiceRow
						value={prefs.visionModel}
						options={[
							{ value: "builtin-local:qwen2.5-vl-7b", label: t("farsight.brain.builtin") },
							{ value: "local-ollama", label: t("farsight.brain.ollama") },
						]}
						onChange={(visionModel) => update({ visionModel })}
					/>
				</SettingRow>
			</SettingSection>

			<SettingSection section={SETTINGS_SECTION["farsight-prefs"]}>
				<SettingRow title={t("farsight.prefs.mode")}>
					<ChoiceRow
						value={prefs.mode}
						options={[
							{ value: "drive", label: t("farsight.prefs.modeDrive") },
							{ value: "guide", label: t("farsight.prefs.modeGuide") },
							{ value: "dry-run", label: t("farsight.prefs.modeDryRun") },
						]}
						onChange={(mode) => update({ mode })}
					/>
				</SettingRow>
				<SettingRow title={t("farsight.prefs.stt")}>
					<ChoiceRow
						value={prefs.sttEngine}
						options={[
							{ value: "stream", label: t("farsight.prefs.sttStream") },
							{ value: "local", label: t("farsight.prefs.sttLocal") },
							{ value: "duplex", label: t("farsight.prefs.sttDuplex") },
						]}
						onChange={(sttEngine) => update({ sttEngine, duplex: sttEngine === "duplex" })}
					/>
				</SettingRow>
				<SettingRow title={t("farsight.prefs.screenControl")}>
					<Switch checked={prefs.screenControl} onChange={(screenControl) => update({ screenControl })} label={t("farsight.prefs.screenControl")} />
				</SettingRow>
				<SettingRow title={t("farsight.prefs.duplex")}>
					<Switch checked={prefs.duplex} onChange={(duplex) => update({ duplex })} label={t("farsight.prefs.duplex")} />
				</SettingRow>
				<SettingRow title={t("farsight.prefs.tts")}>
					<Switch checked={prefs.ttsOn} onChange={(ttsOn) => update({ ttsOn })} label={t("farsight.prefs.tts")} />
				</SettingRow>
				<SettingRow title={t("farsight.prefs.capsule")} description={t("farsight.prefs.capsuleHint")}>
					<ChoiceRow
						value={prefs.hidden ? "hidden" : prefs.collapsed ? "orb" : "expanded"}
						options={[
							{ value: "expanded", label: t("farsight.prefs.capsuleExpanded") },
							{ value: "orb", label: t("farsight.prefs.capsuleOrb") },
							{ value: "hidden", label: t("farsight.prefs.capsuleHidden") },
						]}
						onChange={(shape) => update({ hidden: shape === "hidden", collapsed: shape !== "expanded" })}
					/>
				</SettingRow>
			</SettingSection>

			<SettingSection section={SETTINGS_SECTION["farsight-models"]}>
				{MODELS.map((model) => {
					const state = modelStates[model.id] ?? (model.id === "streaming-asr" ? "bundled" : "idle");
					const downloadable = Boolean(model.downloadUrl);
					return (
						<SettingRow key={model.id} title={model.name} description={tx(model.roleKey)}>
							<div className="flex items-center gap-2">
								<span className="rounded-full bg-foreground/[0.07] px-2 py-0.5 text-[11px] text-muted-foreground">
									{tx(model.tierKey)}
								</span>
								{health[model.id] && (
									<span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-500">{tx("farsight.models.running")}</span>
								)}
								<span className="text-[12px] text-muted-foreground">{tx(`farsight.models.state.${state}`)}</span>
								{downloadable && state !== "downloaded" && state !== "downloading" && (
									<button
										type="button"
										onClick={() => void downloadModel(model)}
										className="h-7 rounded-full bg-primary px-3 text-[12px] font-medium text-primary-foreground"
									>
										{t("farsight.models.download")}
									</button>
								)}
							</div>
						</SettingRow>
					);
				})}
			</SettingSection>
		</div>
	);
}
