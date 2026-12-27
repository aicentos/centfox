import {
	focusInputEditor,
	insertPlainText,
} from "@domains/conversation/components/input-bar/editor/inputEditorHandle";
import { SuggestionBubblesView } from "@centfox-org/theme-ui/chat";
import { useSuggestionBubblesModel } from "../hooks/useSuggestionBubblesModel";

interface SuggestionBubblesProps {
	/** 点击建议直发：以建议文本作为独立 prompt 立即发送。 */
	onSend: (overrideText?: string) => Promise<void>;
}

/**
 * 输入预测建议：渲染在 MessageList 下方、InputBar 上方，垂直排列 0-3 条；第一条可按 Tab 填入输入框。
 * 点击即把该建议作为独立 prompt 直发。建议为空时整块不渲染动画内容。
 */
export function SuggestionBubbles({ onSend }: SuggestionBubblesProps): JSX.Element {
	const model = useSuggestionBubblesModel();

	return (
		<SuggestionBubblesView
			suggestions={model.suggestions}
			tabHintVisible={model.tabHintVisible}
			sendTooltip={model.sendTooltip}
			editTooltip={model.editTooltip}
			// 编辑＝把建议插到光标处：输入框已有草稿时保留原文，用户只补需要的部分。
			onEdit={(text) => {
				insertPlainText(text);
				focusInputEditor();
			}}
			onSend={(text) => void onSend(text)}
		/>
	);
}
