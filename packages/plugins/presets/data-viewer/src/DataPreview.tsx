import type {
	PluginFilePreviewProps,
	PluginPreviewTextRange,
} from "@centfox-org/plugin-sdk";
import {
	PluginPreviewToolbar,
	PluginPreviewToolbarButton,
	PluginPreviewToolbarSeparator,
	useTranslation,
} from "@centfox-org/plugin-sdk";
import type { JSX } from "react";
import {
	lazy,
	Suspense,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type ArchiveTreeNode,
	buildArchiveTree,
	buildMergedTableSelection,
	buildSandboxedHtmlDocument,
	computeTextRange,
	type DelimitedTable,
	type EpubBook,
	formatBytes,
	type Notebook,
	parseDelimited,
	parseEpub,
	parseMermaid,
	parseNotebook,
	parseZipDirectory,
	pruneArchiveTree,
	type ZipDirectory,
} from "./parsers";

// Heavy renderers stay in their own chunks: markdown (react-markdown) and
// mermaid are fetched only when a file actually needs them.
const MarkdownView = lazy(() =>
	import("./MarkdownView").then((module) => ({ default: module.MarkdownView })),
);
const MermaidDiagram = lazy(() =>
	import("./MermaidView").then((module) => ({ default: module.MermaidDiagram })),
);

const TABLE_EXTENSIONS = new Set(["csv", "tsv", "psv", "ssv"]);
const TABLE_DELIMITERS: Record<string, string> = { csv: ",", tsv: "\t", psv: "|", ssv: ";" };
const HTML_EXTENSIONS = new Set(["html", "htm", "xhtml"]);
const MARKDOWN_EXTENSIONS = new Set(["md", "markdown"]);
const MERMAID_EXTENSIONS = new Set(["mermaid", "mmd"]);
const ARCHIVE_EXTENSIONS = new Set([
	"zip", "jar", "war", "ear", "apk", "ipa", "vsix", "nupkg", "whl", "crx",
]);

type ViewKind = "table" | "html" | "markdown" | "mermaid" | "archive" | "epub" | "notebook";

function viewKind(extension: string): ViewKind {
	if (TABLE_EXTENSIONS.has(extension)) return "table";
	if (HTML_EXTENSIONS.has(extension)) return "html";
	if (MARKDOWN_EXTENSIONS.has(extension)) return "markdown";
	if (MERMAID_EXTENSIONS.has(extension)) return "mermaid";
	if (ARCHIVE_EXTENSIONS.has(extension)) return "archive";
	if (extension === "epub") return "epub";
	return "notebook";
}

type LoadState =
	| { status: "loading" }
	| { status: "error"; message: string }
	| { status: "loaded"; text: string; bytes: ArrayBuffer | null };

interface PendingSelection {
	text: string;
	range?: PluginPreviewTextRange;
}

const TAB_CLASS =
	"cursor-pointer rounded-[7px] px-[10px] py-[4px] text-[12px] font-semibold transition-colors";
const TAB_ACTIVE = "bg-[var(--background)] text-[var(--foreground)] shadow-[var(--shadow-sm)]";
const TAB_IDLE = "text-[var(--muted-foreground)] hover:text-[var(--foreground)]";
const NOTICE_CLASS =
	"shrink-0 border-t border-[color-mix(in_srgb,var(--border)_50%,transparent)] bg-[var(--muted)] px-[12px] py-[6px] text-[11px] text-[var(--muted-foreground)]";

function SourceView({
	text,
	onTextSelection,
}: {
	text: string;
	onTextSelection?: (selection: PendingSelection | null) => void;
}): JSX.Element {
	const ref = useRef<HTMLPreElement | null>(null);
	const capture = () => {
		if (!onTextSelection || !ref.current) return;
		const selection = window.getSelection();
		if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
			onTextSelection(null);
			return;
		}
		const range = selection.getRangeAt(0);
		if (!ref.current.contains(range.commonAncestorContainer)) return;
		// Offset of the selection inside the source text, via a prefix range.
		const prefix = document.createRange();
		prefix.selectNodeContents(ref.current);
		prefix.setEnd(range.startContainer, range.startOffset);
		const startOffset = prefix.toString().length;
		const selected = selection.toString();
		if (selected.trim() === "") {
			onTextSelection(null);
			return;
		}
		onTextSelection({
			text: selected,
			range: computeTextRange(text, startOffset, startOffset + selected.length),
		});
	};
	return (
		<pre
			ref={ref}
			onMouseUp={capture}
			onKeyUp={capture}
			className="min-h-full bg-[var(--card)] p-[16px] text-[12px] leading-[1.6] whitespace-pre-wrap break-words text-[var(--foreground)]"
		>
			<code>{text}</code>
		</pre>
	);
}

function TableView({
	table,
	selected,
	onToggleRow,
	onTextSelection,
}: {
	table: DelimitedTable;
	selected: ReadonlySet<number>;
	onToggleRow: (rowIndex: number, extendRange: boolean) => void;
	onTextSelection?: (selection: PendingSelection | null) => void;
}): JSX.Element {
	const { t } = useTranslation();
	const [header, ...body] = table.rows;
	if (!header) {
		return (
			<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
				{t("state.empty")}
			</div>
		);
	}
	const width = header.length;
	const captureTextSelection = () => {
		if (!onTextSelection) return;
		const text = window.getSelection()?.toString() ?? "";
		onTextSelection(text.trim() === "" ? null : { text });
	};
	return (
		<table
			className="w-full border-collapse text-[12px] text-[var(--foreground)]"
			onMouseUp={captureTextSelection}
		>
			<thead className="sticky top-0 z-10 bg-[var(--muted)]">
				<tr>
					<th className="w-[44px] border-b border-[var(--border)] px-[8px] py-[6px] text-right font-normal text-[var(--muted-foreground)] tabular-nums">
						#
					</th>
					{header.map((cell, column) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: columns have no stable id
						<th
							key={column}
							className="border-b border-l border-[var(--border)] px-[8px] py-[6px] text-left font-semibold whitespace-nowrap"
						>
							{cell}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{body.map((row, bodyIndex) => {
					const rowIndex = bodyIndex + 1;
					const isSelected = selected.has(rowIndex);
					return (
						<tr
							// biome-ignore lint/suspicious/noArrayIndexKey: rows have no stable id
							key={rowIndex}
							aria-selected={isSelected}
							className={`cursor-pointer ${isSelected ? "bg-[color-mix(in_srgb,var(--primary)_14%,transparent)]" : "hover:bg-[var(--muted)]"}`}
							onClick={(event) => {
								// A drag text-selection ends with a click; don't toggle then.
								if ((window.getSelection()?.toString() ?? "") !== "") return;
								onToggleRow(rowIndex, event.shiftKey);
							}}
						>
							<td className="border-b border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[8px] py-[5px] text-right text-[var(--muted-foreground)] tabular-nums select-none">
								{rowIndex}
							</td>
							{Array.from({ length: width }, (_, column) => (
								<td
									// biome-ignore lint/suspicious/noArrayIndexKey: columns have no stable id
									key={column}
									className="max-w-[360px] truncate border-b border-l border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[8px] py-[5px] whitespace-nowrap"
									title={row[column] ?? ""}
								>
									{row[column] ?? ""}
								</td>
							))}
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}

function ArchiveTreeRows({
	node,
	depth,
	expanded,
	onToggle,
}: {
	node: ArchiveTreeNode;
	depth: number;
	expanded: ReadonlySet<string>;
	onToggle: (path: string) => void;
}): JSX.Element {
	return (
		<>
			{node.children.map((child) => {
				const isOpen = expanded.has(child.path);
				return (
					<div key={child.path}>
						<div
							className="flex items-center gap-[6px] px-[10px] py-[4px] text-[12px] text-[var(--foreground)] hover:bg-[var(--muted)]"
							style={{ paddingLeft: `${10 + depth * 18}px` }}
						>
							{child.isDirectory ? (
								<button
									type="button"
									aria-expanded={isOpen}
									className="flex min-w-0 flex-1 cursor-pointer items-center gap-[6px] text-left"
									onClick={() => onToggle(child.path)}
								>
									<span className="w-[12px] shrink-0 text-[var(--muted-foreground)]">
										{isOpen ? "▾" : "▸"}
									</span>
									<span className="truncate font-semibold" title={child.path}>
										{child.name}/
									</span>
									<span className="shrink-0 text-[11px] text-[var(--muted-foreground)] tabular-nums">
										{child.fileCount} · {formatBytes(child.totalSize)}
									</span>
								</button>
							) : (
								<>
									<span className="w-[12px] shrink-0" />
									<span className="min-w-0 flex-1 truncate" title={child.path}>
										{child.name}
									</span>
									<span className="shrink-0 text-[11px] text-[var(--muted-foreground)] tabular-nums">
										{formatBytes(child.size)}
										{child.compressedSize !== child.size &&
											` (${formatBytes(child.compressedSize)})`}
									</span>
									{child.modified && (
										<span className="hidden shrink-0 text-[11px] text-[var(--muted-foreground)] tabular-nums sm:inline">
											{child.modified.slice(0, 10)}
										</span>
									)}
								</>
							)}
						</div>
						{child.isDirectory && isOpen && (
							<ArchiveTreeRows
								node={child}
								depth={depth + 1}
								expanded={expanded}
								onToggle={onToggle}
							/>
						)}
					</div>
				);
			})}
		</>
	);
}

function ArchiveView({
	directory,
	filter,
}: {
	directory: ZipDirectory;
	filter: string;
}): JSX.Element {
	const { t } = useTranslation();
	const tree = useMemo(() => buildArchiveTree(directory.entries), [directory]);
	const visible = useMemo(() => pruneArchiveTree(tree, filter), [tree, filter]);
	// Top-level directories (and, while searching, every surviving branch)
	// are open by default; clicking toggles against that default.
	const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
	const searching = filter.trim() !== "";
	const expanded = useMemo(() => {
		const open = new Set<string>();
		const walk = (node: ArchiveTreeNode, depth: number) => {
			for (const child of node.children) {
				if (!child.isDirectory) continue;
				const defaultOpen = searching || depth === 0;
				if (defaultOpen !== toggled.has(child.path)) open.add(child.path);
				walk(child, depth + 1);
			}
		};
		if (visible) walk(visible, 0);
		return open;
	}, [visible, toggled, searching]);
	const toggle = useCallback((path: string) => {
		setToggled((previous) => {
			const next = new Set(previous);
			if (next.has(path)) next.delete(path);
			else next.add(path);
			return next;
		});
	}, []);
	if (!visible || visible.children.length === 0) {
		return (
			<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
				{t("state.empty")}
			</div>
		);
	}
	return (
		<div className="py-[4px]">
			<ArchiveTreeRows node={visible} depth={0} expanded={expanded} onToggle={toggle} />
		</div>
	);
}

function NotebookOutputView({
	output,
}: {
	output: Notebook["cells"][number]["outputs"][number];
}): JSX.Element {
	const { t } = useTranslation();
	const frameClass =
		"overflow-x-auto border-t border-[color-mix(in_srgb,var(--border)_50%,transparent)] p-[10px]";
	if (output.kind === "image" && output.imageDataUrl) {
		return (
			<div className={frameClass}>
				<img src={output.imageDataUrl} alt={t("notebook.imageOutput")} className="max-w-full" />
				{output.text && (
					<pre className="mt-[6px] text-[12px] whitespace-pre-wrap text-[var(--muted-foreground)]">
						{output.text}
					</pre>
				)}
			</div>
		);
	}
	if (output.kind === "html") {
		return (
			<div className={frameClass}>
				<iframe
					title={t("notebook.htmlOutput")}
					srcDoc={buildSandboxedHtmlDocument(output.text)}
					sandbox=""
					referrerPolicy="no-referrer"
					className="h-[240px] w-full border-0 bg-white"
				/>
			</div>
		);
	}
	if (output.kind === "markdown") {
		return (
			<div className={frameClass}>
				<Suspense fallback={<pre className="text-[12px] whitespace-pre-wrap">{output.text}</pre>}>
					<MarkdownView text={output.text} />
				</Suspense>
			</div>
		);
	}
	return (
		<pre
			className={`${frameClass} text-[12px] leading-[1.6] whitespace-pre-wrap break-words ${
				output.kind === "error" || output.streamName === "stderr"
					? "text-[var(--destructive)]"
					: "text-[var(--muted-foreground)]"
			}`}
		>
			{output.text}
		</pre>
	);
}

function NotebookView({ notebook }: { notebook: Notebook }): JSX.Element {
	const { t } = useTranslation();
	if (notebook.cells.length === 0) {
		return (
			<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
				{t("state.empty")}
			</div>
		);
	}
	return (
		<div className="flex flex-col gap-[10px] p-[12px]">
			{notebook.cells.map((cell, index) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: cells have no stable id
					key={index}
					className="overflow-hidden rounded-[9px] border border-[color-mix(in_srgb,var(--border)_60%,transparent)]"
				>
					<div className="flex items-center gap-[8px] bg-[var(--muted)] px-[10px] py-[4px] text-[11px] text-[var(--muted-foreground)]">
						<span className="font-bold tracking-wider uppercase">{cell.type}</span>
						{cell.type === "code" && (
							<span className="tabular-nums">In [{cell.executionCount ?? " "}]</span>
						)}
					</div>
					{cell.type === "markdown" ? (
						<div className="p-[10px]">
							<Suspense
								fallback={
									<pre className="text-[12px] whitespace-pre-wrap break-words">{cell.source}</pre>
								}
							>
								<MarkdownView text={cell.source} />
							</Suspense>
						</div>
					) : (
						<pre className="overflow-x-auto bg-[var(--card)] p-[10px] text-[12px] leading-[1.6] whitespace-pre-wrap break-words text-[var(--foreground)]">
							{cell.source}
						</pre>
					)}
					{cell.outputs.map((output, outputIndex) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: outputs have no stable id
						<NotebookOutputView key={outputIndex} output={output} />
					))}
				</div>
			))}
		</div>
	);
}

function EpubView({
	book,
	onTextSelection,
}: {
	book: EpubBook;
	onTextSelection?: (selection: PendingSelection | null) => void;
}): JSX.Element {
	const { t } = useTranslation();
	const [chapterIndex, setChapterIndex] = useState(0);
	const chapter = book.chapters[Math.min(chapterIndex, Math.max(0, book.chapters.length - 1))];
	if (book.chapters.length === 0) {
		return (
			<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
				{t("state.empty")}
			</div>
		);
	}
	return (
		<div className="flex min-h-full">
			<nav
				aria-label={t("epub.chapters")}
				className="sticky top-0 max-h-full w-[200px] shrink-0 self-start overflow-y-auto border-r border-[color-mix(in_srgb,var(--border)_50%,transparent)] p-[8px]"
			>
				{(book.title || book.creator) && (
					<div className="px-[6px] pb-[8px]">
						{book.title && (
							<div className="text-[13px] font-semibold text-[var(--foreground)]">{book.title}</div>
						)}
						{book.creator && (
							<div className="text-[11px] text-[var(--muted-foreground)]">{book.creator}</div>
						)}
					</div>
				)}
				{book.chapters.map((item, index) => (
					<button
						key={item.id}
						type="button"
						aria-current={index === chapterIndex}
						className={`block w-full cursor-pointer truncate rounded-[6px] px-[6px] py-[4px] text-left text-[12px] ${
							index === chapterIndex
								? "bg-[var(--muted)] font-semibold text-[var(--foreground)]"
								: "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
						}`}
						title={item.title}
						onClick={() => setChapterIndex(index)}
					>
						{item.title}
					</button>
				))}
			</nav>
			<article
				className="min-w-0 flex-1 p-[16px] text-[13px] leading-[1.75] whitespace-pre-wrap break-words text-[var(--foreground)]"
				onMouseUp={() => {
					if (!onTextSelection) return;
					const text = window.getSelection()?.toString() ?? "";
					onTextSelection(text.trim() === "" ? null : { text });
				}}
			>
				{chapter?.text}
			</article>
		</div>
	);
}

export default function DataPreview({ file, host }: PluginFilePreviewProps): JSX.Element {
	const { t } = useTranslation();
	const extension = (file.extension || file.name.split(".").pop() || "").toLowerCase();
	const kind = viewKind(extension);
	const [state, setState] = useState<LoadState>({ status: "loading" });
	const [mode, setMode] = useState<"preview" | "source">("preview");
	const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
	const [filter, setFilter] = useState("");
	const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
	const [sentNotice, setSentNotice] = useState("");
	const [epub, setEpub] = useState<
		{ status: "loading" } | { status: "error" } | { status: "ready"; book: EpubBook }
	>({ status: "loading" });
	const lastClickedRow = useRef<number | null>(null);
	const scrollContainer = useRef<HTMLDivElement | null>(null);
	const savedScrollTop = useRef(0);

	// Reset per-file UI state when the host swaps in a different file.
	useEffect(() => {
		setMode("preview");
		setSelected(new Set());
		setFilter("");
		setPendingSelection(null);
		setSentNotice("");
		lastClickedRow.current = null;
		savedScrollTop.current = 0;
	}, [file]);

	useEffect(() => {
		let cancelled = false;
		const load = (initial: boolean) => {
			if (initial) setState({ status: "loading" });
			const read =
				kind === "archive" || kind === "epub"
					? file.readBytes().then((bytes) => ({ text: "", bytes }))
					: file.readText().then((text) => ({ text, bytes: null }));
			read
				.then(({ text, bytes }) => {
					if (!cancelled) setState({ status: "loaded", text, bytes });
				})
				.catch(() => {
					if (!cancelled) setState({ status: "error", message: t("error.read") });
				});
		};
		load(true);
		// Live-update on disk changes; scroll position is restored below.
		const watcher = file.watch(() => load(false));
		return () => {
			cancelled = true;
			watcher.dispose();
		};
	}, [file, kind, t]);

	// EPUB extraction is async (deflate); other kinds parse synchronously.
	useEffect(() => {
		if (kind !== "epub" || state.status !== "loaded" || !state.bytes) return;
		let cancelled = false;
		setEpub({ status: "loading" });
		parseEpub(state.bytes)
			.then((book) => {
				if (!cancelled) setEpub({ status: "ready", book });
			})
			.catch(() => {
				if (!cancelled) setEpub({ status: "error" });
			});
		return () => {
			cancelled = true;
		};
	}, [kind, state]);

	// Keep the reading position across watch-triggered reloads.
	useLayoutEffect(() => {
		if (state.status === "loaded" && scrollContainer.current) {
			scrollContainer.current.scrollTop = savedScrollTop.current;
		}
	}, [state]);

	const parsed = useMemo(() => {
		if (state.status !== "loaded") return null;
		try {
			switch (kind) {
				case "table":
					return {
						kind,
						table: parseDelimited(state.text, TABLE_DELIMITERS[extension] ?? ","),
					} as const;
				case "archive":
					return {
						kind,
						directory: parseZipDirectory(state.bytes ?? new ArrayBuffer(0)),
					} as const;
				case "notebook":
					return { kind, notebook: parseNotebook(state.text) } as const;
				case "mermaid":
					return { kind, diagram: parseMermaid(state.text) } as const;
				default:
					return { kind } as const;
			}
		} catch {
			return { kind, error: true } as const;
		}
	}, [state, kind, extension]);

	const toggleRow = (rowIndex: number, extendRange: boolean) => {
		setSentNotice("");
		setSelected((previous) => {
			const next = new Set(previous);
			if (extendRange && lastClickedRow.current !== null) {
				const [from, to] = [
					Math.min(lastClickedRow.current, rowIndex),
					Math.max(lastClickedRow.current, rowIndex),
				];
				for (let row = from; row <= to; row += 1) next.add(row);
			} else if (next.has(rowIndex)) {
				next.delete(rowIndex);
			} else {
				next.add(rowIndex);
			}
			return next;
		});
		lastClickedRow.current = rowIndex;
	};

	/**
	 * P0-3: ONE merged send for every selected segment. Previously each
	 * contiguous run was its own sendToAgent call and the host's single
	 * pending context meant later segments overwrote earlier ones.
	 */
	const sendSelectedRows = async () => {
		if (!host?.sendToAgent || !parsed || "error" in parsed || parsed.kind !== "table") return;
		const selectionId =
			typeof crypto !== "undefined" && "randomUUID" in crypto
				? crypto.randomUUID()
				: `${Date.now()}-${Math.random().toString(36).slice(2)}`;
		const merged = buildMergedTableSelection(parsed.table.rows, selected, selectionId);
		if (!merged) return;
		await host.sendToAgent({ kind: "table-region", range: merged.range, text: merged.text });
		setSentNotice(t("notice.sentRows", { count: merged.rowCount }));
	};

	const sendTextSelection = async () => {
		if (!host?.sendToAgent || !pendingSelection) return;
		await host.sendToAgent({
			kind: "selection",
			text: pendingSelection.text,
			range: pendingSelection.range,
		});
		setSentNotice(t("notice.sentSelection"));
		setPendingSelection(null);
	};

	const meta = (() => {
		if (kind === "epub" && epub.status === "ready") {
			return t("meta.epub", { count: epub.book.totalChapters });
		}
		if (!parsed || "error" in parsed) return "";
		switch (parsed.kind) {
			case "table":
				return t("meta.table", {
					rows: parsed.table.totalRows,
					columns: parsed.table.columnCount,
				});
			case "archive":
				return t("meta.archive", { count: parsed.directory.totalEntries });
			case "notebook":
				return t("meta.notebook", {
					count: parsed.notebook.totalCells,
					language: parsed.notebook.language ?? "",
				});
			case "mermaid":
				return parsed.diagram.diagramType ?? "";
			default:
				return "";
		}
	})();

	const notice = (() => {
		if (sentNotice) return sentNotice;
		if (kind === "epub" && epub.status === "ready" && epub.book.truncated) {
			return t("notice.epubTruncated", {
				shown: epub.book.chapters.length,
				total: epub.book.totalChapters,
			});
		}
		if (!parsed || "error" in parsed) return "";
		if (parsed.kind === "table" && (parsed.table.truncatedRows || parsed.table.truncatedColumns)) {
			return t("notice.tableTruncated", {
				shownRows: parsed.table.rows.length,
				totalRows: parsed.table.totalRows,
				shownColumns: parsed.table.rows[0]?.length ?? 0,
				totalColumns: parsed.table.columnCount,
			});
		}
		if (parsed.kind === "archive" && parsed.directory.truncated) {
			return t("notice.archiveTruncated", {
				shown: parsed.directory.entries.length,
				total: parsed.directory.totalEntries,
			});
		}
		if (parsed.kind === "notebook" && parsed.notebook.truncated) {
			return t("notice.notebookTruncated", {
				shown: parsed.notebook.cells.length,
				total: parsed.notebook.totalCells,
			});
		}
		return "";
	})();

	const showTabs =
		kind === "html" || kind === "mermaid" || kind === "markdown" || kind === "notebook";
	const captureRenderedSelection = () => {
		if (!host?.sendToAgent) return;
		const text = window.getSelection()?.toString() ?? "";
		setPendingSelection(text.trim() === "" ? null : { text });
	};

	return (
		<div className="relative flex h-full min-h-0 flex-1 flex-col bg-[var(--background)] font-[var(--font-sans)]">
			<div className="flex shrink-0 flex-wrap items-center gap-[8px] border-b border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[10px] py-[7px]">
				{showTabs && (
					<div className="flex items-center gap-[2px] rounded-[9px] bg-[var(--muted)] p-[2px]">
						<button
							type="button"
							className={`${TAB_CLASS} ${mode === "preview" ? TAB_ACTIVE : TAB_IDLE}`}
							onClick={() => setMode("preview")}
						>
							{t("tab.preview")}
						</button>
						<button
							type="button"
							className={`${TAB_CLASS} ${mode === "source" ? TAB_ACTIVE : TAB_IDLE}`}
							onClick={() => setMode("source")}
						>
							{t("tab.source")}
						</button>
					</div>
				)}
				{kind === "archive" && (
					<input
						type="search"
						value={filter}
						onChange={(event) => setFilter(event.target.value)}
						placeholder={t("archive.filter")}
						aria-label={t("archive.filter")}
						className="h-[26px] w-[180px] rounded-[7px] border border-[var(--border)] bg-[var(--background)] px-[8px] text-[12px] text-[var(--foreground)] outline-none placeholder:text-[var(--muted-foreground)]"
					/>
				)}
				<div className="ml-auto flex items-center gap-[8px] text-[11px] text-[var(--muted-foreground)]">
					{meta && <span className="tabular-nums">{meta}</span>}
					<span className="rounded-full bg-[var(--muted)] px-[7px] py-[2px] font-bold tracking-wider uppercase">
						{extension}
					</span>
					{file.size > 0 && <span className="tabular-nums">{formatBytes(file.size)}</span>}
				</div>
			</div>

			<div
				ref={scrollContainer}
				className="min-h-0 flex-1 overflow-auto"
				onScroll={(event) => {
					savedScrollTop.current = event.currentTarget.scrollTop;
				}}
			>
				{state.status === "loading" && (
					<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
						{t("state.loading")}
					</div>
				)}
				{state.status === "error" && (
					<div className="flex h-full items-center justify-center text-[13px] text-[var(--destructive)]">
						{state.message}
					</div>
				)}
				{state.status === "loaded" && parsed && "error" in parsed && (
					<div className="flex h-full items-center justify-center px-[16px] text-center text-[13px] text-[var(--destructive)]">
						{t("error.parse")}
					</div>
				)}
				{state.status === "loaded" && kind === "epub" && epub.status === "loading" && (
					<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
						{t("state.loading")}
					</div>
				)}
				{state.status === "loaded" && kind === "epub" && epub.status === "error" && (
					<div className="flex h-full items-center justify-center px-[16px] text-center text-[13px] text-[var(--destructive)]">
						{t("error.parse")}
					</div>
				)}
				{state.status === "loaded" && kind === "epub" && epub.status === "ready" && (
					<EpubView book={epub.book} onTextSelection={setPendingSelection} />
				)}
				{state.status === "loaded" &&
					parsed &&
					!("error" in parsed) &&
					kind !== "epub" &&
					(mode === "source" && showTabs ? (
						<SourceView text={state.text} onTextSelection={setPendingSelection} />
					) : parsed.kind === "table" ? (
						<TableView
							table={parsed.table}
							selected={selected}
							onToggleRow={toggleRow}
							onTextSelection={setPendingSelection}
						/>
					) : parsed.kind === "archive" ? (
						<ArchiveView directory={parsed.directory} filter={filter} />
					) : parsed.kind === "notebook" ? (
						// biome-ignore lint/a11y/noStaticElementInteractions: text-selection capture only
						<div onMouseUp={captureRenderedSelection}>
							<NotebookView notebook={parsed.notebook} />
						</div>
					) : parsed.kind === "mermaid" ? (
						<Suspense
							fallback={
								<div className="p-[12px] text-[12px] text-[var(--muted-foreground)]">
									{t("state.loading")}
								</div>
							}
						>
							<MermaidDiagram source={state.text} />
						</Suspense>
					) : parsed.kind === "markdown" ? (
						// biome-ignore lint/a11y/noStaticElementInteractions: text-selection capture only
						<div className="p-[16px]" onMouseUp={captureRenderedSelection}>
							<Suspense
								fallback={
									<pre className="text-[12px] whitespace-pre-wrap break-words">{state.text}</pre>
								}
							>
								<MarkdownView text={state.text} />
							</Suspense>
						</div>
					) : (
						// sandbox="" : no scripts, forms, popups or same-origin access;
						// the injected CSP also blocks external subresources.
						<iframe
							title={file.name}
							srcDoc={buildSandboxedHtmlDocument(state.text)}
							sandbox=""
							referrerPolicy="no-referrer"
							className="h-full min-h-[320px] w-full border-0 bg-white"
						/>
					))}
			</div>

			{/* 发送类舞台操作统一走 SDK 浮动毛玻璃工具栏（与 office/media/svg/model3d 一致）。 */}
			{host?.sendToAgent &&
				((kind === "table" && selected.size > 0) || pendingSelection) && (
					<PluginPreviewToolbar ariaLabel={t("toolbar.label")}>
						{kind === "table" && selected.size > 0 && (
							<>
								<PluginPreviewToolbarButton
									label={t("action.sendRows", { count: selected.size })}
									onClick={sendSelectedRows}
								/>
								<PluginPreviewToolbarButton
									label={t("action.clearSelection")}
									onClick={() => {
										setSelected(new Set());
										setSentNotice("");
									}}
								/>
							</>
						)}
						{kind === "table" && selected.size > 0 && pendingSelection && (
							<PluginPreviewToolbarSeparator />
						)}
						{pendingSelection && (
							<PluginPreviewToolbarButton
								label={t("action.sendSelection", { count: pendingSelection.text.length })}
								onClick={sendTextSelection}
							/>
						)}
					</PluginPreviewToolbar>
				)}
			{notice && <div className={NOTICE_CLASS}>{notice}</div>}
		</div>
	);
}
