import { recordInputFilesAdded } from "@shared/lib/app-monitor-events";
import { isImagePath } from "@shared/lib/input-tokens";
import { prepareLocalAttachments } from "@shared/lib/remote-attachments";
import { pathBasename } from "@shared/lib/utils";
import type { MentionedFile } from "@shared/store/atoms";
import { browserCapturesAtom, messageNotesAtom } from "@shared/store/atoms";
import type { FilePreviewContext, FilePreviewItem } from "@shared/store/file-preview-atoms";
		for (const { path } of prepared) {
			if (isImagePath(path)) insertImageToken(path, undefined, store);
			else insertFileToken(path, false, undefined, store);
			const sizeBytes = await readFileSize(path);
			additions.push({
				path,
				name: pathBasename(path),
				isDirectory: false,
				...(sizeBytes === undefined ? {} : { sizeBytes }),
			});
		}
		if (additions.length > 0) recordInputFilesAdded("file-dialog", additions);
		focusInputEditor(store);
	}, [activeRuntimeId, effectiveCwd, hasSession, store]);

	const openImagePreview = useCallback(
		(index: number) => setFilePreview({ items: [...imageAttachments], index }),
		[imageAttachments, setFilePreview],
	);
	const removeImage = useCallback(
		(path: string) => {
			removeImageToken(path, store);
			focusInputEditor(store);
		},
		[store],
	);
	const removePromptAttachment = useCallback(() => setPromptAttachment(null), [setPromptAttachment]);
	const removeAppshot = useCallback(() => setAppshotAttachment(null), [setAppshotAttachment]);
	const cancelPendingEdit = useCallback(() => {
		setCaptures([]);
		setNotes([]);
		setPendingMessageEdit(null);
		setInputValue("");
		setMentionedFiles([]);
		setAppshotAttachment(null);
	}, [setCaptures, setNotes, setAppshotAttachment, setInputValue, setMentionedFiles, setPendingMessageEdit]);

	return {
		cancelPendingEdit,
		handleSelectFiles,
		handleSelectImages,
		openImagePreview,
		removeAppshot,
		removeImage,
		removePromptAttachment,
	};
}
