import { join } from "node:path";
import { getCentfoxHomePath } from "@centfox/action-rpc";

export function getKnowledgeRoot(): string {
	return join(getCentfoxHomePath(), "knowledges");
}
