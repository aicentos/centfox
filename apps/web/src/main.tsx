import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// markdown.css 不在这里引：它随 Markdown 分包懒加载（见 MarkdownChunk）。
import "./styles.css";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
