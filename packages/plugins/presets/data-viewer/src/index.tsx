import {
	definePlugin,
	type PluginFilePreviewProps,
	useTranslation,
} from "@centfox-org/plugin-sdk";
import { Button } from "@centfox-org/ui";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
	type DelimitedTable,
	formatBytes,
	type MermaidDiagram,
	type Notebook,
	parseDelimited,
	parseMermaid,
	parseNotebook,
	parseZipDirectory,
	rowsToTsv,
	type ZipDirectory,
} from "./parsers";
import "./style.css";

const TABLE_EXTENSIONS = new Set(["csv", "tsv"]);
const HTML_EXTENSIONS = new Set(["html", "htm"]);
const MERMAID_EXTENSIONS = new Set(["mermaid", "mmd"]);
const ARCHIVE_EXTENSIONS = new Set(["zip", "jar", "apk", "epub"]);

type ViewKind = "table" | "html" | "mermaid" | "archive" | "notebook";

function viewKind(extension: string): ViewKind {
	if (TABLE_EXTENSIONS.has(extension)) return "table";
	if (HTML_EXTENSIONS.has(extension)) return "html";
	if (MERMAID_EXTENSIONS.has(extension)) return "mermaid";
	if (ARCHIVE_EXTENSIONS.has(extension)) return "archive";
	return "notebook";
}

type LoadState =
	| { status: "loading" }
	| { status: "error"; message: string }
	| { status: "loaded"; text: string; bytes: ArrayBuffer | null };

const TAB_CLASS =
	"cursor-pointer rounded-[7px] px-[10px] py-[4px] text-[12px] font-semibold transition-colors";
const TAB_ACTIVE = "bg-[var(--background)] text-[var(--foreground)] shadow-[var(--shadow-sm)]";
const TAB_IDLE = "text-[var(--muted-foreground)] hover:text-[var(--foreground)]";
const NOTICE_CLASS =
	"shrink-0 border-t border-[color-mix(in_srgb,var(--border)_50%,transparent)] bg-[var(--muted)] px-[12px] py-[6px] text-[11px] text-[var(--muted-foreground)]";

function SourceView({ text }: { text: string }) {
	return (
		<pre className="min-h-full bg-[var(--card)] p-[16px] text-[12px] leading-[1.6] whitespace-pre-wrap break-words text-[var(--foreground)]">
			<code>{text}</code>
		</pre>
	);
}

function TableView({
	table,
	selected,
	onToggleRow,
}: {
	table: DelimitedTable;
	selected: ReadonlySet<number>;
	onToggleRow: (rowIndex: number, extendRange: boolean) => void;
}) {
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
	return (
		<table className="w-full border-collapse text-[12px] text-[var(--foreground)]">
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
							onClick={(event) => onToggleRow(rowIndex, event.shiftKey)}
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

function ArchiveView({ directory, filter }: { directory: ZipDirectory; filter: string }) {
	const { t } = useTranslation();
	const needle = filter.trim().toLowerCase();
	const visible = needle
		? directory.entries.filter((entry) => entry.name.toLowerCase().includes(needle))
		: directory.entries;
	if (visible.length === 0) {
		return (
			<div className="flex h-full items-center justify-center text-[13px] text-[var(--muted-foreground)]">
				{t("state.empty")}
			</div>
		);
	}
	return (
		<table className="w-full border-collapse text-[12px] text-[var(--foreground)]">
			<thead className="sticky top-0 z-10 bg-[var(--muted)]">
				<tr>
					<th className="border-b border-[var(--border)] px-[10px] py-[6px] text-left font-semibold">
						{t("archive.name")}
					</th>
					<th className="w-[110px] border-b border-[var(--border)] px-[10px] py-[6px] text-right font-semibold">
						{t("archive.size")}
					</th>
					<th className="w-[110px] border-b border-[var(--border)] px-[10px] py-[6px] text-right font-semibold">
						{t("archive.compressed")}
					</th>
					<th className="w-[150px] border-b border-[var(--border)] px-[10px] py-[6px] text-right font-semibold">
						{t("archive.modified")}
					</th>
				</tr>
			</thead>
			<tbody>
				{visible.map((entry, index) => (
					<tr
						// biome-ignore lint/suspicious/noArrayIndexKey: entries may share names
						key={`${index}-${entry.name}`}
						className="hover:bg-[var(--muted)]"
					>
						<td
							className={`max-w-0 truncate border-b border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[10px] py-[5px] ${entry.isDirectory ? "font-semibold" : ""}`}
							title={entry.name}
						>
							{entry.name}
						</td>
						<td className="border-b border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[10px] py-[5px] text-right tabular-nums">
							{entry.isDirectory ? "—" : formatBytes(entry.size)}
						</td>
						<td className="border-b border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[10px] py-[5px] text-right text-[var(--muted-foreground)] tabular-nums">
							{entry.isDirectory ? "—" : formatBytes(entry.compressedSize)}
						</td>
						<td className="border-b border-[color-mix(in_srgb,var(--border)_50%,transparent)] px-[10px] py-[5px] text-right text-[var(--muted-foreground)] tabular-nums">
							{entry.modified ? entry.modified.slice(0, 10) : "—"}
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

function NotebookView({ notebook }: { notebook: Notebook }) {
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
							<span className="tabular-nums">
								In [{cell.executionCount ?? " "}]
							</span>
						)}
					</div>
					<pre
						className={`overflow-x-auto p-[10px] text-[12px] leading-[1.6] whitespace-pre-wrap break-words text-[var(--foreground)] ${cell.type === "markdown" ? "font-[var(--font-sans)]" : "bg-[var(--card)]"}`}
					>
						{cell.source}
					</pre>
					{cell.outputs.map((output, outputIndex) => (
						<pre
							// biome-ignore lint/suspicious/noArrayIndexKey: outputs have no stable id
							key={outputIndex}
							className={`overflow-x-auto border-t border-[color-mix(in_srgb,var(--border)_50%,transparent)] p-[10px] text-[12px] leading-[1.6] whitespace-pre-wrap break-words ${output.kind === "error" ? "text-[var(--destructive)]" : "text-[var(--muted-foreground)]"}`}
						>
							{output.kind === "image"
								? `${t("notebook.imageOutput")}${output.text ? `\n${output.text}` : ""}`
								: output.text}
						</pre>
					))}
				</div>
			))}
		</div>
	);
}

function MermaidView({ diagram, source }: { diagram: MermaidDiagram; source: string }) {
	const { t } = useTranslation();
	if (diagram.nodes.length === 0 && diagram.edges.length === 0) {
		return (
			<div className="flex flex-col">
				<div className="px-[12px] pt-[10px] text-[12px] text-[var(--muted-foreground)]">
					{t("mermaid.unparsed")}
				</div>
				<SourceView text={source} />
			</div>
		);
	}
	const labelOf = (id: string) => diagram.nodes.find((node) => node.id === id)?.label ?? id;
	return (
		<div className="flex flex-col gap-[14px] p-[12px] text-[12px] text-[var(--foreground)]">
			<section>
				<h3 className="mb-[6px] text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
					{t("mermaid.nodes", { count: diagram.nodes.length })}
				</h3>
				<div className="flex flex-wrap gap-[6px]">
					{diagram.nodes.map((node) => (
						<span
							key={node.id}
							className="rounded-full bg-[var(--muted)] px-[9px] py-[3px]"
							title={node.id}
						>
							{node.label}
							{node.label !== node.id && (
								<span className="ml-[5px] text-[var(--muted-foreground)]">{node.id}</span>
							)}
						</span>
					))}
				</div>
			</section>
			<section>
				<h3 className="mb-[6px] text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
					{t("mermaid.edges", { count: diagram.edges.length })}
				</h3>
				<ul className="flex flex-col gap-[3px]">
					{diagram.edges.map((edge, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: edges may repeat
						<li key={index} className="flex flex-wrap items-center gap-[6px]">
							<span className="font-medium">{labelOf(edge.from)}</span>
							<span className="text-[var(--muted-foreground)]">
								—{edge.label ? ` ${edge.label} ` : ""}→
							</span>
							<span className="font-medium">{labelOf(edge.to)}</span>
						</li>
					))}
				</ul>
			</section>
			<p className="text-[11px] text-[var(--muted-foreground)]">{t("mermaid.note")}</p>
		</div>
	);
}

function DataPreview({ file, host }: PluginFilePreviewProps) {
	const { t } = useTranslation();
	const extension = (file.extension || file.name.split(".").pop() || "").toLowerCase();
	const kind = viewKind(extension);
	const [state, setState] = useState<LoadState>({ status: "loading" });
	const [mode, setMode] = useState<"preview" | "source">("preview");
	const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
	const [filter, setFilter] = useState("");
	const lastClickedRow = useRef<number | null>(null);
	const scrollContainer = useRef<HTMLDivElement | null>(null);
	const savedScrollTop = useRef(0);

	// Reset per-file UI state when the host swaps in a different file.
	useEffect(() => {
		setMode("preview");
		setSelected(new Set());
		setFilter("");
		lastClickedRow.current = null;
		savedScrollTop.current = 0;
	}, [file]);

	useEffect(() => {
		let cancelled = false;
		const load = (initial: boolean) => {
			if (initial) setState({ status: "loading" });
			const read =
				kind === "archive"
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
	}, [file, kind]);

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
						table: parseDelimited(state.text, extension === "tsv" ? "\t" : ","),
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

	const sendSelectedRows = async () => {
		if (!host?.sendToAgent || !parsed || "error" in parsed || parsed.kind !== "table") return;
		const { rows } = parsed.table;
		const header = rows[0];
		if (!header) return;
		const sorted = [...selected].sort((a, b) => a - b);
		// One table-region context per contiguous run of selected rows.
		const runs: [number, number][] = [];
		for (const row of sorted) {
			const last = runs[runs.length - 1];
			if (last && row === last[1] + 1) last[1] = row;
			else runs.push([row, row]);
		}
		for (const [startRow, endRow] of runs) {
			await host.sendToAgent({
				kind: "table-region",
				range: {
					startRow,
					startColumn: 0,
					endRow,
					endColumn: Math.max(0, header.length - 1),
				},
				text: rowsToTsv([header, ...rows.slice(startRow, endRow + 1)]),
			});
		}
	};

	const meta = (() => {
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

	const showTabs = kind === "html" || kind === "mermaid";

	return (
		<div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--background)] font-[var(--font-sans)]">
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
						className="h-[26px] w-[180px] rounded-[7px] border border-[var(--border)] bg-[var(--background)] px-[8px] text-[12px] text-[var(--foreground)] outline-none placeholder:text-[var(--muted-foreground)]"
					/>
				)}
				{kind === "table" && host?.sendToAgent && selected.size > 0 && (
					<Button type="button" variant="secondary" size="xs" onClick={sendSelectedRows}>
						{t("action.sendRows", { count: selected.size })}
					</Button>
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
				{state.status === "loaded" &&
					parsed &&
					!("error" in parsed) &&
					(parsed.kind === "table" ? (
						<TableView table={parsed.table} selected={selected} onToggleRow={toggleRow} />
					) : parsed.kind === "archive" ? (
						<ArchiveView directory={parsed.directory} filter={filter} />
					) : parsed.kind === "notebook" ? (
						<NotebookView notebook={parsed.notebook} />
					) : parsed.kind === "mermaid" ? (
						mode === "preview" ? (
							<MermaidView diagram={parsed.diagram} source={state.text} />
						) : (
							<SourceView text={state.text} />
						)
					) : mode === "preview" ? (
						// sandbox="" : no scripts, forms, popups or same-origin access.
						<iframe
							title={file.name}
							srcDoc={state.text}
							sandbox=""
							className="h-full min-h-[320px] w-full border-0 bg-white"
						/>
					) : (
						<SourceView text={state.text} />
					))}
			</div>
			{notice && <div className={NOTICE_CLASS}>{notice}</div>}
		</div>
	);
}

export default definePlugin({
	activate(ctx) {
		ctx.ui.registerFilePreview({
			id: "data-viewer",
			label: "%plugin.name%",
			extensions: [
				"csv",
				"tsv",
				"html",
				"htm",
				"mermaid",
				"mmd",
				"zip",
				"jar",
				"apk",
				"epub",
				"ipynb",
			],
			mimeTypes: [
				"text/csv",
				"text/tab-separated-values",
				"text/html",
				"application/zip",
				"application/java-archive",
				"application/vnd.android.package-archive",
				"application/epub+zip",
				"application/x-ipynb+json",
			],
			// Above the built-in text fallback so html/htm open rendered.
			priority: 100,
			capabilities: { tableRegion: true, download: true },
			component: DataPreview,
		});
	},
});
