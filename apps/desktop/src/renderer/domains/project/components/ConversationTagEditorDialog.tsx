import { ConversationTagEditorDialogView } from "@centfox-org/theme-ui/project/ConversationTagEditorDialogView";
import { useConversationTagEditorModel } from "../hooks/useConversationTagEditorModel";

export function ConversationTagEditorDialog(): JSX.Element | null {
	const model = useConversationTagEditorModel();
	return model ? <ConversationTagEditorDialogView {...model} /> : null;
}
