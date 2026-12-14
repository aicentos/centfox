import "@centfox/markdown/markdown.css";
import { MarkdownView } from "@centfox/markdown";

/**
 * Markdown 渲染的懒加载分包入口：react-markdown + remark-gfm +
 * rehype-highlight（lowlight common 集）是 Web 包最重的一块，连同
 * markdown.css 一起只在 LazyMarkdown 动态 import 时才下载。不要在
 * 其他地方静态 import 本文件或 @centfox/markdown，否则分包失效。
 */
export default MarkdownView;
