import { ConversationTagEditorSplashView } from "@centfox-org/theme-ui/project/ConversationTagEditorSplashView";
import { useConversationTagEditorModel } from "../hooks/useConversationTagEditorModel";

export function ConversationTagEditorSplash(): JSX.Element {
	return <ConversationTagEditorSplashView {...useConversationTagEditorModel()} />;
}
