import Anthropic from '@anthropic-ai/sdk';
import type { Logger } from '@muse-agent/shared';

import type { ClaudeMessage, ModelGateway, ModelTurnRequest } from '../../application/model-gateway.js';
import type { AgentObserver } from '../../domain/events.js';

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AnthropicGatewayOptions {
  client: Anthropic;
  model: string;
  maxTokens: number;
  effort: Effort;
  /** Fallback de servidor ante rechazos de los clasificadores de seguridad. */
  fallbacks: boolean;
  /** `summarized` = resumen legible del razonamiento; `omitted` = bloques vacíos (mismo coste). */
  showThinking: boolean;
  logger: Logger;
}

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/**
 * Reintentos ante un stream que se corta a medias (conexión caída, tool input ilegible).
 * Lo que falla antes del primer evento (credenciales, config) no se reintenta: fallaría igual.
 */
const MAX_STREAM_RETRIES = 2;

/**
 * Adaptador de la Claude API (Messages, namespace beta por los fallbacks).
 *
 * - Streaming siempre: evita timeouts con `max_tokens` altos y muestra el texto en vivo.
 * - Adaptive thinking + `effort`: el modelo decide cuánto pensar.
 * - Prompt caching: breakpoint en el system prompt + caché automática del historial.
 * - Los errores tipados de la API (429, 5xx…) ya los reintenta el SDK (`maxRetries`);
 *   aquí solo reintentamos lo que el SDK no cubre.
 */
export class AnthropicModelGateway implements ModelGateway {
  constructor(private readonly options: AnthropicGatewayOptions) {}

  async complete(request: ModelTurnRequest, observer: AgentObserver): Promise<ClaudeMessage> {
    for (let attempt = 0; ; attempt++) {
      const stream = this.options.client.beta.messages.stream(
        {
          model: this.options.model,
          max_tokens: this.options.maxTokens,
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          messages: request.messages,
          tools: request.tools,
          cache_control: { type: 'ephemeral' },
          thinking: { type: 'adaptive', display: this.options.showThinking ? 'summarized' : 'omitted' },
          output_config: { effort: this.options.effort },
          ...(this.options.fallbacks && { betas: [FALLBACK_BETA], fallbacks: 'default' as const }),
        },
        request.signal ? { signal: request.signal } : {},
      );

      const progress = { started: false };
      stream.on('streamEvent', () => (progress.started = true));
      stream.on('text', (delta) => observer.onTextDelta?.(delta));
      stream.on('thinking', (delta) => observer.onThinkingDelta?.(delta));

      try {
        const message = await stream.finalMessage();
        this.report(message, observer);
        return message;
      } catch (error) {
        const retryable =
          progress.started &&
          !(error instanceof Anthropic.APIError) &&
          !request.signal?.aborted &&
          attempt < MAX_STREAM_RETRIES;
        if (!retryable) throw error;
        this.options.logger.warn({ err: error, attempt }, 'stream interrumpido; reintentando el turno');
        observer.onRetry?.('La respuesta se interrumpió; reintentando…');
      }
    }
  }

  private report(message: ClaudeMessage, observer: AgentObserver): void {
    const fallbackUsed = (message.usage.iterations ?? []).some((entry) => entry.type === 'fallback_message');
    if (message.stop_reason === 'refusal') {
      this.options.logger.warn({ details: message.stop_details }, 'el modelo rechazó la petición');
    }
    observer.onModelResponse?.({
      model: message.model,
      stopReason: message.stop_reason,
      fallbackUsed,
      usage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
      },
    });
  }
}
