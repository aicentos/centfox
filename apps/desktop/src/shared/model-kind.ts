/**
 * 模型类型分类：拉取模型列表时不再过滤非对话模型，而是给每个模型打类型标，
 * 设置页按类型分组/打徽标展示；只有 `chat` 进对话运行时注册表。
 *
 * 分类依据按可信度排序：上游显式声明的 `type` / 输出模态 / 生成方法，
 * 其次模型 id 的命名规律。认不出的按 `chat` 处理——宁可把一个未知模型当对话
 * 模型列出（调用失败用户能看到），也不要像旧逻辑那样把整类模型静默滤掉。
 */
export type ModelKind = "chat" | "image" | "video" | "audio" | "embedding" | "rerank" | "moderation" | "other";

export const MODEL_KINDS: readonly ModelKind[] = [
	"chat",
	"image",
	"video",
	"audio",
	"embedding",
	"rerank",
	"moderation",
	"other",
];

/** 非对话类型的展示顺序（对话模型在设置页按系列分组，排在最前）。 */
export const NON_CHAT_MODEL_KIND_ORDER: readonly Exclude<ModelKind, "chat">[] = [
	"image",
	"video",
	"audio",
	"embedding",
	"rerank",
	"moderation",
	"other",
];

export interface ModelKindHints {
	/** 上游声明的模型类型，如 OpenCode Go 的 `type: "chat" | "embedding" | "decision"`。 */
	readonly type?: string;
	/** 上游声明的输出模态，如 models.dev 的 `modalities.output: ["image"]`。 */
	readonly outputModalities?: readonly string[];
	/** Gemini 的 `supportedGenerationMethods`，如 `embedContent` / `generateContent`。 */
	readonly generationMethods?: readonly string[];
}

/** 上游 `type` 字段的已知写法 → 类型。认不出的不表态，交给 id 规律。 */
const TYPE_KINDS: Readonly<Record<string, ModelKind>> = {
	chat: "chat",
	completion: "chat",
	completions: "chat",
	responses: "chat",
	"chat-completion": "chat",
	embedding: "embedding",
	embeddings: "embedding",
	image: "image",
	"image-generation": "image",
	video: "video",
	"video-generation": "video",
	audio: "audio",
	speech: "audio",
	tts: "audio",
	asr: "audio",
	transcription: "audio",
	rerank: "rerank",
	reranking: "rerank",
	moderation: "moderation",
	decision: "other",
};

/**
 * id 命名规律。顺序即优先级：先认专用接口的（embedding/rerank/moderation），
 * 再认生成类（video/image/audio），最后认走专用参数的 other。
 * 注意 `gpt-4o-audio-preview` / `*-realtime-*` / `*-live-*` 这类走独立流式
 * 接口的语音模型归 audio，不当普通对话模型用。
 */
const ID_KIND_RULES: ReadonlyArray<{ kind: Exclude<ModelKind, "chat">; pattern: RegExp }> = [
	{ kind: "embedding", pattern: /embedding|embed|(^|[-_/])bge[-_]|(^|[-_/])e5[-_]|(^|[-_/])gte[-_]/i },
	{ kind: "rerank", pattern: /rerank/i },
	{ kind: "moderation", pattern: /moderation/i },
	{
		kind: "video",
		pattern:
			/veo|sora|kling|runway|hailuo|seedance|pika|text-to-video|image-to-video|(^|[-_/])i2v|(^|[-_/])t2v|wan[\d.]*-video|cogvideo|video-gen|grok-imagine-video|imagine-video|(^|[-_])video($|[-_])/i,
	},
	{
		kind: "image",
		pattern:
			/dall-e|imagen|gpt-image|qwen-image|z-image|flux|stable-diffusion|sdxl|midjourney|seedream|wanx|kolors|cogview|ideogram|recraft|nano-banana|grok-imagine|(^|[-_/])i2i|(^|[-_/])t2i|(^|[-_])image($|[-_])/i,
	},
	{
		kind: "audio",
		pattern:
			/whisper|tts|asr|speech|cosyvoice|paraformer|sensevoice|lyria|transcribe|realtime|-live-|livetranslate|(^|[-_])audio($|[-_])|(^|[-_])voice($|[-_])|(^|[-_])music($|[-_])/i,
	},
	{
		kind: "other",
		pattern:
			/deep-research|computer-use|-character|(^|[-_])decision($|[-_])|^jev-|-ocr($|[-_])|-asr($|[-_])|-mt-|(^|[-_])aqa($|[-_])/i,
	},
];

export function classifyModelKind(id: string, hints?: ModelKindHints): ModelKind {
	const declared = hints?.type?.trim().toLowerCase();
	if (declared && TYPE_KINDS[declared]) return TYPE_KINDS[declared];

	const methods = hints?.generationMethods;
	if (methods && methods.length > 0 && !methods.includes("generateContent")) {
		if (methods.some((method) => /embed/i.test(method))) return "embedding";
		// predict / predictLongRunning 是 Imagen / Veo 的入口，靠 id 区分图/视频；
		// countTokens / aqa 等只剩专用方法的归 other。
		const byId = classifyById(id);
		return byId === "chat" ? "other" : byId;
	}

	const byId = classifyById(id);
	if (byId !== "chat") return byId;

	const output = hints?.outputModalities?.map((modality) => modality.toLowerCase());
	if (output && output.length > 0 && !output.includes("text")) {
		if (output.includes("image")) return "image";
		if (output.includes("video")) return "video";
		if (output.includes("audio")) return "audio";
		if (output.includes("embedding")) return "embedding";
		return "other";
	}
	return "chat";
}

function classifyById(id: string): ModelKind {
	for (const rule of ID_KIND_RULES) {
		if (rule.pattern.test(id)) return rule.kind;
	}
	return "chat";
}

/** 缺省（手搓配置、旧数据）视为对话模型。类型谓词让 else 分支能收窄出非对话类型。 */
export function isChatModelKind(kind: ModelKind | undefined): kind is "chat" | undefined {
	return kind === undefined || kind === "chat";
}
