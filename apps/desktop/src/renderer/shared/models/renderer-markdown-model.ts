import type { TextBlockViewProps } from "@centfox-org/theme-ui/chat";

export type RendererMarkdownModel = Pick<
	TextBlockViewProps,
	"host" | "theme" | "labels" | "getFileIconClass" | "onOpenFile" | "onRevealFile" | "onOpenUrl"
>;
