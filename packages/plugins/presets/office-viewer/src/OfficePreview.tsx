import { type PluginFilePreviewProps, useTranslation } from "@centfox-org/plugin-sdk";
import { lazy, Suspense, useEffect, useState, type JSX } from "react";
import { ErrorState, LoadingState } from "./components/PreviewState";
import { isSpreadsheetExtension } from "./office-formats";

/**
 * Each format renderer (pdf.js, docx-preview, pptx-renderer, SheetJS) is a
 * separate chunk fetched only when a file of that format is opened; opening
 * a PDF no longer downloads the spreadsheet/PPTX code and vice versa.
 */
const PdfPreview = lazy(() =>
	import("./components/PdfPreview").then((module) => ({ default: module.PdfPreview })),
);
const DocxPreview = lazy(() =>
	import("./components/DocxPreview").then((module) => ({ default: module.DocxPreview })),
);
const PptxPreview = lazy(() =>
	import("./components/PptxPreview").then((module) => ({ default: module.PptxPreview })),
);
const SpreadsheetPreview = lazy(() =>
	import("./components/spreadsheet/SpreadsheetPreview").then((module) => ({
		default: module.SpreadsheetPreview,
	})),
);

export default function OfficePreview(props: PluginFilePreviewProps): JSX.Element {
	const { t } = useTranslation();
	const [revision, setRevision] = useState(0);

	useEffect(() => {
		const watcher = props.file.watch(() => setRevision((value) => value + 1));
		return () => watcher.dispose();
	}, [props.file]);

	const extension = props.file.extension;
	let preview: JSX.Element;
	if (extension === "pdf") {
		preview = <PdfPreview key={revision} {...props} />;
	} else if (extension === "docx") {
		preview = <DocxPreview key={revision} {...props} />;
	} else if (extension === "pptx") {
		preview = <PptxPreview key={revision} {...props} />;
	} else if (isSpreadsheetExtension(extension)) {
		preview = <SpreadsheetPreview key={revision} {...props} />;
	} else {
		return <ErrorState message={t("error.unsupportedFormat")} />;
	}
	return (
		<Suspense
			fallback={
				<div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--background)]">
					<LoadingState />
				</div>
			}
		>
			{preview}
		</Suspense>
	);
}
