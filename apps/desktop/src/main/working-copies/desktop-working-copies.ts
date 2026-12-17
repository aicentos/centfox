import { join } from "node:path";
import { WorkingCopyService } from "@centfox/runtime-node/working-copy";
import { getRuntimeManager } from "../runtimes/manager.js";
import { centfoxRootDir } from "../runtimes/paths.js";

let desktopWorkingCopies: WorkingCopyService | undefined;

/** One service per process, so landings never overlap. Copies live under `~/.centfox/swarm/working-copies`. */
export function getDesktopWorkingCopies(): WorkingCopyService {
	desktopWorkingCopies ??= new WorkingCopyService({
		root: join(centfoxRootDir(), "swarm", "working-copies"),
		resolveGit: async () => {
			const { git } = await getRuntimeManager().getStatus();
			return git.available ? (git.executablePath ?? null) : null;
		},
	});
	return desktopWorkingCopies;
}
