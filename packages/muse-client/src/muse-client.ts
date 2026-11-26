import { MuseApiError, toMuseApiError } from './errors.js';
import { withRetry } from './retry.js';
import {
  SIZE_BY_ASPECT_RATIO,
  type ChatRequest,
  type ChatResult,
  type GeneratedImage,
  type GenerateImageRequest,
  type ImageMimeType,
  type ImageOutputFormat,
  type ImageSource,
  type ReasoningEffort,
} from './types.js';

export interface MuseClientOptions {
  apiKey: string;
  baseUrl?: string;
  chatModel?: string;
  imageModel?: string;
  imageOutputFormat?: ImageOutputFormat;
  /** Timeout por intento, en ms. */
  timeoutMs?: number;
  maxAttempts?: number;
  retryBaseDelayMs?: number;
  /** Inyectable para tests. */
  fetch?: typeof globalThis.fetch;
}

const MIME_BY_FORMAT: Record<ImageOutputFormat, ImageMimeType> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

interface ChatCompletionResponse {
  model?: string;
  choices?: {
    finish_reason?: string;
    message?: { content?: string | null; refusal?: string | null };
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

interface ImagesResponse {
  data?: { b64_json?: string; revised_prompt?: string }[];
}

/**
 * Cliente de la Meta Model API (https://api.meta.ai/v1).
 *
 * - Chat / visión: `POST /chat/completions` (OpenAI-compatible, Muse Spark).
 * - Imágenes:      `POST /images/generations` (Muse Image).
 *
 * No depende de ningún SDK: `fetch` nativo + reintentos con backoff + timeout por intento.
 */
export class MuseClient {
  private readonly baseUrl: string;
  private readonly chatModel: string;
  private readonly imageModel: string;
  private readonly imageOutputFormat: ImageOutputFormat;
  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly retryBaseDelayMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;

  constructor(private readonly options: MuseClientOptions) {
    if (!options.apiKey) throw new Error('MuseClient: falta apiKey (MODEL_API_KEY).');
    this.baseUrl = (options.baseUrl ?? 'https://api.meta.ai/v1').replace(/\/+$/, '');
    this.chatModel = options.chatModel ?? 'muse-spark-1.3';
    this.imageModel = options.imageModel ?? 'muse-image-1.0';
    this.imageOutputFormat = options.imageOutputFormat ?? 'jpeg';
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.maxAttempts = options.maxAttempts ?? 3;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 1_000;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** Conversación de texto (o multimodal) con Muse Spark. */
  async chat(request: ChatRequest): Promise<ChatResult> {
    const body = await this.post<ChatCompletionResponse>(
      'chat/completions',
      {
        model: this.chatModel,
        messages: request.messages,
        reasoning_effort: request.reasoningEffort ?? 'low',
        max_completion_tokens: request.maxCompletionTokens ?? 8_000,
      },
      request.signal,
    );

    const choice = body.choices?.[0];
    if (!choice?.message)
      throw new MuseApiError('Muse no devolvió ninguna respuesta.', undefined, 'empty_response');
    if (choice.message.refusal) {
      throw new MuseApiError(`Muse rechazó la petición: ${choice.message.refusal}`, undefined, 'refusal');
    }
    if (choice.finish_reason === 'length') {
      throw new MuseApiError(
        'La respuesta de Muse se cortó (max_completion_tokens).',
        undefined,
        'truncated',
      );
    }
    const text = choice.message.content?.trim();
    if (!text) throw new MuseApiError('Muse devolvió una respuesta vacía.', undefined, 'empty_response');

    return {
      text,
      model: body.model ?? this.chatModel,
      ...(body.usage && {
        usage: {
          promptTokens: body.usage.prompt_tokens ?? 0,
          completionTokens: body.usage.completion_tokens ?? 0,
        },
      }),
    };
  }

  /** Pregunta sobre una imagen (visión de Muse Spark). */
  async describeImage(
    image: ImageSource,
    question: string,
    options: { reasoningEffort?: ReasoningEffort; signal?: AbortSignal } = {},
  ): Promise<ChatResult> {
    const url =
      image.kind === 'url'
        ? image.url
        : `data:${image.mimeType};base64,${Buffer.from(image.bytes).toString('base64')}`;

    return this.chat({
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url } },
            { type: 'text', text: question },
          ],
        },
      ],
      reasoningEffort: options.reasoningEffort ?? 'low',
      ...(options.signal && { signal: options.signal }),
    });
  }

  /** Genera una imagen con Muse Image. */
  async generateImage(request: GenerateImageRequest): Promise<GeneratedImage> {
    const body = await this.post<ImagesResponse>(
      'images/generations',
      {
        model: this.imageModel,
        prompt: request.prompt,
        n: 1,
        size: SIZE_BY_ASPECT_RATIO[request.aspectRatio],
        response_format: 'b64_json',
        output_format: this.imageOutputFormat,
        reasoning_strength: request.reasoning,
        user: request.endUserId,
      },
      request.signal,
    );

    const first = body.data?.[0];
    if (!first?.b64_json)
      throw new MuseApiError('Muse no devolvió ninguna imagen.', undefined, 'empty_response');

    return {
      bytes: new Uint8Array(Buffer.from(first.b64_json, 'base64')),
      mimeType: MIME_BY_FORMAT[this.imageOutputFormat],
      revisedPrompt: first.revised_prompt ?? null,
    };
  }

  // ---------------------------------------------------------------------------

  private post<T>(path: string, payload: unknown, signal?: AbortSignal): Promise<T> {
    return withRetry(
      async () => {
        const attemptSignal = signal
          ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
          : AbortSignal.timeout(this.timeoutMs);

        let response: Response;
        try {
          response = await this.fetchImpl(`${this.baseUrl}/${path}`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${this.options.apiKey}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(payload),
            signal: attemptSignal,
          });
        } catch (error) {
          if (signal?.aborted) throw error; // cancelación del llamador: no se reintenta
          const isTimeout = error instanceof DOMException && error.name === 'TimeoutError';
          throw new MuseApiError(
            isTimeout ? `Muse ${path}: timeout tras ${this.timeoutMs} ms` : `Muse ${path}: error de red`,
            undefined,
            isTimeout ? 'timeout' : 'network_error',
            { cause: error },
          );
        }

        if (!response.ok) throw await toMuseApiError(response, path);
        return (await response.json()) as T;
      },
      {
        attempts: this.maxAttempts,
        baseDelayMs: this.retryBaseDelayMs,
        isRetryable: (error) => error instanceof MuseApiError && error.retryable,
        ...(signal && { signal }),
      },
    );
  }
}
