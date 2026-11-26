/** Esfuerzo de razonamiento de Muse Spark. Los modelos Muse siempre razonan; esto ajusta cuánto. */
export type ReasoningEffort = 'low' | 'medium' | 'high';

/** `low` = una pasada (rápido); `high` = planifica antes de dibujar (por defecto en Muse Image). */
export type ImageReasoning = 'low' | 'high';

export type ImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
export type ImageOutputFormat = 'jpeg' | 'png' | 'webp';

/** `size` en Muse solo fija la relación de aspecto; la resolución final la decide el modelo. */
export const SIZE_BY_ASPECT_RATIO = {
  '1:1': '1024x1024',
  '3:2': '1536x1024',
  '2:3': '1024x1536',
  '16:9': '1792x1024',
  '9:16': '1024x1792',
} as const;
export type AspectRatio = keyof typeof SIZE_BY_ASPECT_RATIO;
export const ASPECT_RATIOS = Object.keys(SIZE_BY_ASPECT_RATIO) as [AspectRatio, ...AspectRatio[]];

// --- Chat completions (subconjunto OpenAI-compatible que usamos) -----------------

export type ChatContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'developer' | 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export interface ChatRequest {
  messages: ChatMessage[];
  reasoningEffort?: ReasoningEffort;
  /** Los tokens de razonamiento cuentan como salida: deja margen. */
  maxCompletionTokens?: number;
  signal?: AbortSignal;
}

export interface ChatResult {
  text: string;
  model: string;
  usage?: { promptTokens: number; completionTokens: number };
}

// --- Imágenes ---------------------------------------------------------------------

export interface GenerateImageRequest {
  prompt: string;
  aspectRatio: AspectRatio;
  reasoning: ImageReasoning;
  /** Identificador estable y seudónimo del usuario final (ayuda a Meta a detectar abuso). */
  endUserId: string;
  signal?: AbortSignal;
}

export interface GeneratedImage {
  bytes: Uint8Array;
  mimeType: ImageMimeType;
  revisedPrompt: string | null;
}

export type ImageSource =
  { kind: 'bytes'; bytes: Uint8Array; mimeType: ImageMimeType } | { kind: 'url'; url: string };
