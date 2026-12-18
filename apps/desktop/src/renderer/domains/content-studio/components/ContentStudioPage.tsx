import { useContentStudioModel } from "../hooks/useContentStudioModel";
import { ContentStudioView } from "./ContentStudioView";

/** 内容创作（短剧工作台）连接层入口：状态/存储/跳转在 model，展示在 View。 */
export function ContentStudioPage(): JSX.Element {
	return <ContentStudioView model={useContentStudioModel()} />;
}
