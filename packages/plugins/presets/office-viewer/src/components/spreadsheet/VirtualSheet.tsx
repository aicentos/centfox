import type { PluginFilePreviewHost } from "@centfox-org/plugin-sdk";
import { useTranslation } from "@centfox-org/plugin-sdk";
import { Button } from "@centfox-org/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { OVERSCAN } from "./constants";
import {
	buildSheetSelectionText,
	cellRangeLabel,
	normalizeCellRange,
	type CellRange,
} from "./selection";
import { SheetHeaders } from "./SheetHeaders";
import { getSheetHeight, getSheetWidth, getVisibleRange } from "./sheetGeometry";
import type { SheetModel, SheetViewport } from "./types";
import { VisibleCells } from "./VisibleCells";

const INITIAL_VIEWPORT: SheetViewport = { width: 0, height: 0, top: 0, left: 0 };

export function VirtualSheet({
	sheet,
	host,
}: {
	sheet: SheetModel;
	host?: PluginFilePreviewHost;
}): JSX.Element {
	const { t } = useTranslation();
	const scrollerRef = useRef<HTMLDivElement | null>(null);
	const [viewport, setViewport] = useState<SheetViewport>(INITIAL_VIEWPORT);
	const [selection, setSelection] = useState<CellRange | null>(null);
	const [sent, setSent] = useState(false);
	const anchorRef = useRef<{ row: number; column: number } | null>(null);
	const draggingRef = useRef(false);

	useEffect(() => {
		const element = scrollerRef.current;
		if (!element) return;
		const updateSize = () =>
			setViewport((current) => ({
				...current,
				width: element.clientWidth,
				height: element.clientHeight,
			}));
		updateSize();
		const observer = new ResizeObserver(updateSize);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	// Dragging may end outside the sheet; listen globally while mounted.
	useEffect(() => {
		const stop = () => {
			draggingRef.current = false;
		};
		document.addEventListener("pointerup", stop);
		document.addEventListener("pointercancel", stop);
		return () => {
			document.removeEventListener("pointerup", stop);
			document.removeEventListener("pointercancel", stop);
		};
	}, []);

	const visible = useMemo(
		() =>
			getVisibleRange(sheet, viewport.top, viewport.left, viewport.height, viewport.width, OVERSCAN),
		[sheet, viewport],
	);

	const onCellPointerDown = useCallback(
		(row: number, column: number, extend: boolean) => {
			setSent(false);
			if (extend && anchorRef.current) {
				setSelection(normalizeCellRange(anchorRef.current, { row, column }));
				return;
			}
			anchorRef.current = { row, column };
			draggingRef.current = true;
			setSelection(normalizeCellRange({ row, column }, { row, column }));
		},
		[],
	);

	const onCellPointerEnter = useCallback((row: number, column: number) => {
		if (!draggingRef.current || !anchorRef.current) return;
		setSelection(normalizeCellRange(anchorRef.current, { row, column }));
	}, []);

	const sendSelection = async () => {
		if (!host?.sendToAgent || !selection) return;
		const selectionId =
			typeof crypto !== "undefined" && "randomUUID" in crypto
				? crypto.randomUUID()
				: `${Date.now()}-${Math.random().toString(36).slice(2)}`;
		await host.sendToAgent({
			kind: "table-region",
			range: { sheetName: sheet.name, ...selection },
			text: buildSheetSelectionText(sheet, selection, selectionId),
		});
		setSent(true);
	};

	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<div
				ref={scrollerRef}
				className="relative min-h-0 flex-1 overflow-auto bg-[var(--background)]"
				onScroll={(event) => {
					const element = event.currentTarget;
					setViewport((current) => ({
						...current,
						top: element.scrollTop,
						left: element.scrollLeft,
					}));
				}}
			>
				<div
					className="relative"
					style={{
						width: getSheetWidth(sheet),
						height: getSheetHeight(sheet),
					}}
				>
					<VisibleCells
						sheet={sheet}
						visible={visible}
						selection={selection}
						onCellPointerDown={onCellPointerDown}
						onCellPointerEnter={onCellPointerEnter}
					/>
					<SheetHeaders sheet={sheet} viewport={viewport} visible={visible} />
				</div>
			</div>
			{selection && host?.sendToAgent && (
				<div className="absolute bottom-[12px] left-[12px] z-40 flex items-center gap-[8px] rounded-full border border-[var(--border)] bg-[var(--background)] px-[12px] py-[6px] shadow-lg">
					<span className="text-[12px] font-medium text-[var(--foreground)] tabular-nums">
						{sheet.name}!{cellRangeLabel(selection)}
					</span>
					<Button type="button" variant="secondary" size="xs" onClick={sendSelection}>
						{t("spreadsheet.sendSelection")}
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="xs"
						onClick={() => {
							setSelection(null);
							anchorRef.current = null;
							setSent(false);
						}}
					>
						{t("spreadsheet.clearSelection")}
					</Button>
					{sent && (
						<span className="text-[11px] text-[var(--muted-foreground)]">
							{t("spreadsheet.sent")}
						</span>
					)}
				</div>
			)}
		</div>
	);
}
