import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ChevronDown, Send, Square, Wrench } from "lucide-react";
import { MarkdownView } from "@centfox/markdown";
import type {
	RemoteQuestionAnswer,
	RemoteToolCallSummary,
	RemoteTranscriptEntry,
} from "@centfox/remote-control";
import type { MessageKey } from "../lib/i18n";
import type { AppState, AppStore } from "../lib/store";
import type { LiveToolCall } from "../lib/transcript";

interface SessionViewProps {
	readonly t: Record<MessageKey, string>;
	readonly state: AppState;
	readonly store: AppStore;
}

export function SessionView({ t, state, store }: SessionViewProps) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const { transcript, sessionState, activeSessionId } = state;
	const running = sessionState?.status === "running" || sessionState?.status === "thinking";

	// 新内容到达时贴底；用户上翻看历史时不打扰（距底 >240px 不滚）。
	useEffect(() => {
		const node = scrollRef.current;
		if (!node) return;
		if (node.scrollHeight - node.scrollTop - node.clientHeight < 240) {
			node.scrollTop = node.scrollHeight;
		}
	}, [transcript, state.question]);

	if (!activeSessionId) {
		return (
			<section className="session-view empty">
				<p className="muted">{t.selectSession}</p>
			</section>
		);
	}

	const active = state.sessions.find((session) => session.id === activeSessionId);

	return (
		<section className="session-view">
			<header className="session-head">
				<div className="session-head-title">
					<strong>{active?.title || active?.projectName || ""}</strong>
					<span className="muted small">
						{active?.projectName}
						{sessionState?.detail ? ` · ${sessionState.detail}` : ""}
						{sessionState?.contextPercent !== undefined
							? ` · ${t.contextUsed} ${Math.round(sessionState.contextPercent)}%`
							: ""}
					</span>
				</div>
				<ModelPicker t={t} state={state} store={store} />
			</header>

			<div className="messages" ref={scrollRef}>
				{transcript.hasMoreHistory ? (
					<button
						type="button"
						className="ghost center"
						disabled={state.historyLoading}
						onClick={() => void store.loadOlderHistory()}
					>
						{state.historyLoading ? t.loadingHistory : t.loadOlder}
					</button>
				) : null}
				{state.historyLoading && transcript.entries.length === 0 ? (
					<p className="muted center">{t.loadingHistory}</p>
				) : null}
				{transcript.entries.map((entry) => (
					<EntryView key={entry.id} entry={entry} t={t} store={store} canFetchFull={state.deviceStatus?.toolResult === true} />
				))}
				{transcript.live ? (
					<div className="entry assistant live">
						{transcript.live.thinking ? (
							<details className="thinking" open={!transcript.live.text}>
								<summary>{t.thinking}</summary>
								<div className="thinking-body">{transcript.live.thinking}</div>
							</details>
						) : null}
						{transcript.live.toolCalls.map((call) => (
							<ToolBlock key={call.toolCallId} call={call} t={t} store={store} canFetchFull={false} />
						))}
						{transcript.live.text ? <MarkdownView content={transcript.live.text} className="md" /> : null}
						<span className="cursor" aria-hidden />
					</div>
				) : null}
				{sessionState?.error ? (
					<p className="error" role="alert">
						{t.sessionError}: {sessionState.error.message}
					</p>
				) : null}
			</div>

			{state.question ? <QuestionPanel t={t} state={state} store={store} /> : null}
			<Composer t={t} state={state} store={store} running={running} />
		</section>
	);
}

function EntryView({
	entry,
	t,
	store,
	canFetchFull,
}: {
	readonly entry: RemoteTranscriptEntry;
	readonly t: Record<MessageKey, string>;
	readonly store: AppStore;
	readonly canFetchFull: boolean;
}) {
	if (entry.kind === "user") {
		return (
			<div className="entry user">
				<div className="bubble">{entry.text}</div>
			</div>
		);
	}
	if (entry.kind === "marker") {
		return <div className="entry marker">{entry.text}</div>;
	}
	return (
		<div className="entry assistant">
			{entry.thinking ? (
				<details className="thinking">
					<summary>{t.thinking}</summary>
					<div className="thinking-body">{entry.thinking}</div>
				</details>
			) : null}
			{entry.toolCalls.map((call) => (
				<ToolBlock key={call.toolCallId} call={call} t={t} store={store} canFetchFull={canFetchFull} />
			))}
			{entry.text ? <MarkdownView content={entry.text} className="md" /> : null}
			{entry.error ? (
				<p className="error" role="alert">
					{entry.error}
				</p>
			) : null}
		</div>
	);
}

function ToolBlock({
	call,
	t,
	store,
	canFetchFull,
}: {
	readonly call: RemoteToolCallSummary | LiveToolCall;
	readonly t: Record<MessageKey, string>;
	readonly store: AppStore;
	readonly canFetchFull: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [full, setFull] = useState<string | undefined>();
	const [fullState, setFullState] = useState<"idle" | "loading" | "failed">("idle");
	const phase = "phase" in call ? call.phase : undefined;
	const running = phase === "generating" || phase === "started" || phase === "updated" || phase === "phase";
	const status = call.isError || phase === "failed" ? t.toolFailed : running ? t.toolRunning : t.toolDone;
	const result = full ?? call.result;

	async function toggle() {
		const next = !open;
		setOpen(next);
		// 预览被截断时才值得拉全文；桌面没声明 toolResult 标志绝不发这个 method。
		if (next && canFetchFull && full === undefined && fullState === "idle" && (call.result?.length ?? 0) >= 500) {
			setFullState("loading");
			try {
				const text = await store.fetchToolResult(call.toolCallId);
				if (text !== undefined) setFull(text);
				else setFullState("failed");
			} catch {
				setFullState("failed");
			}
		}
	}

	return (
		<div className={`tool-block${call.isError ? " failed" : ""}`}>
			<button type="button" className="tool-head" onClick={() => void toggle()} aria-expanded={open}>
				<Wrench size={14} aria-hidden />
				<span className="tool-name">{"label" in call && call.label ? call.label : call.toolName}</span>
				<span className="muted small">
					{status}
					{call.durationMs !== undefined ? ` · ${(call.durationMs / 1000).toFixed(1)}s` : ""}
				</span>
				<ChevronDown size={14} aria-hidden className={open ? "flip" : ""} />
			</button>
			{open ? (
				<div className="tool-body">
					{call.args ? <pre>{call.args}</pre> : null}
					{result ? <pre>{result}</pre> : null}
					{fullState === "loading" ? <p className="muted small">{t.toolLoadingFull}</p> : null}
					{fullState === "failed" ? <p className="muted small">{t.toolFullUnavailable}</p> : null}
				</div>
			) : null}
		</div>
	);
}

function ModelPicker({ t, state, store }: SessionViewProps) {
	const current = state.sessionState?.modelKey;
	if (state.models.length === 0) {
		return <span className="muted small">{state.sessionState?.model ?? t.loadingModels}</span>;
	}
	return (
		<label className="model-picker">
			<span className="muted small">{t.model}</span>
			<select
				value={current ?? ""}
				onChange={(event) => {
					if (event.target.value) void store.configureModel(event.target.value).catch(() => undefined);
				}}
			>
				{current && !state.models.some((model) => model.key === current) ? (
					<option value={current}>{state.sessionState?.model ?? current}</option>
				) : null}
				{state.models.map((model) => (
					<option key={model.key} value={model.key}>
						{model.name} · {model.provider}
					</option>
				))}
			</select>
		</label>
	);
}

function QuestionPanel({ t, state, store }: SessionViewProps) {
	const question = state.question;
	const [selected, setSelected] = useState<Record<number, string[]>>({});
	const [custom, setCustom] = useState<Record<number, string>>({});
	const [busy, setBusy] = useState(false);
	if (!question) return null;

	function toggle(index: number, label: string, multi: boolean) {
		setSelected((prev) => {
			const current = prev[index] ?? [];
			if (multi) {
				return {
					...prev,
					[index]: current.includes(label) ? current.filter((entry) => entry !== label) : [...current, label],
				};
			}
			return { ...prev, [index]: [label] };
		});
	}

	async function submit(cancelled: boolean) {
		if (!question || busy) return;
		setBusy(true);
		try {
			const answers: RemoteQuestionAnswer[] = question.questions.map((item, index) => {
				const picked = selected[index] ?? [];
				const own = (custom[index] ?? "").trim();
				return { question: item.question, answers: own ? [...picked, own] : picked };
			});
			await store.respondQuestion(question.requestId, cancelled, cancelled ? [] : answers);
		} catch {
			// 失败时面板保留，用户可重试；连接状态在侧栏可见。
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="question-panel" role="group" aria-label={t.questionTitle}>
			<strong>{t.questionTitle}</strong>
			{question.questions.map((item, index) => (
				<fieldset key={`${item.header}-${index}`}>
					<legend>
						{item.header ? `${item.header} · ` : ""}
						{item.question}
					</legend>
					<div className="question-options">
						{item.options.map((option) => {
							const active = (selected[index] ?? []).includes(option.label);
							return (
								<button
									key={option.label}
									type="button"
									className={`option${active ? " active" : ""}`}
									aria-pressed={active}
									onClick={() => toggle(index, option.label, item.multiSelect === true)}
								>
									<span>{option.label}</span>
									{option.description ? <small>{option.description}</small> : null}
								</button>
							);
						})}
					</div>
					<input
						value={custom[index] ?? ""}
						onChange={(event) => setCustom((prev) => ({ ...prev, [index]: event.target.value }))}
						placeholder={t.questionCustomPlaceholder}
					/>
				</fieldset>
			))}
			<div className="question-actions">
				<button type="button" className="ghost" disabled={busy} onClick={() => void submit(true)}>
					{t.questionCancel}
				</button>
				<button type="button" className="primary" disabled={busy} onClick={() => void submit(false)}>
					{t.questionSubmit}
				</button>
			</div>
		</div>
	);
}

function Composer({
	t,
	state,
	store,
	running,
}: SessionViewProps & { readonly running: boolean }) {
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | undefined>();
	const online = state.link.status === "online";

	async function submit(event?: FormEvent) {
		event?.preventDefault();
		const value = text.trim();
		if (!value || sending || !online) return;
		setSending(true);
		setError(undefined);
		try {
			await store.sendPrompt(value);
			setText("");
		} catch {
			setError(t.sendFailed);
		} finally {
			setSending(false);
		}
	}

	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
			event.preventDefault();
			void submit();
		}
	}

	return (
		<form className="composer" onSubmit={(event) => void submit(event)}>
			{error ? (
				<p className="error" role="alert">
					{error}
				</p>
			) : null}
			<div className="composer-row">
				<textarea
					value={text}
					onChange={(event) => setText(event.target.value)}
					onKeyDown={onKeyDown}
					placeholder={t.composerPlaceholder}
					rows={2}
					disabled={!online}
				/>
				{running ? (
					<button
						type="button"
						className="abort"
						onClick={() => void store.abortSession().catch(() => undefined)}
					>
						<Square size={15} aria-hidden /> {t.abort}
					</button>
				) : null}
				<button type="submit" className="primary send" disabled={!online || sending || !text.trim()}>
					<Send size={15} aria-hidden /> {t.send}
				</button>
			</div>
		</form>
	);
}
