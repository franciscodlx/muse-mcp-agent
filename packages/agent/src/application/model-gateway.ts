import type Anthropic from '@anthropic-ai/sdk';

import type { AgentObserver } from '../domain/events.js';

/*
 * Usamos los tipos del SDK de Anthropic como contrato de datos (no reinventamos
 * MessageParam/ContentBlock), pero el CLIENTE HTTP queda detrás de este puerto:
 * la aplicación no sabe si hay streaming, reintentos o fallbacks.
 */
export type ClaudeMessage = Anthropic.Beta.BetaMessage;
export type ClaudeMessageParam = Anthropic.Beta.BetaMessageParam;
export type ClaudeContentBlock = Anthropic.Beta.BetaContentBlock;
export type ClaudeContentBlockParam = Anthropic.Beta.BetaContentBlockParam;
export type ClaudeTool = Anthropic.Beta.BetaTool;
export type ClaudeToolUseBlock = Anthropic.Beta.BetaToolUseBlock;
export type ClaudeToolResultBlockParam = Anthropic.Beta.BetaToolResultBlockParam;

export interface ModelTurnRequest {
  system: string;
  messages: ClaudeMessageParam[];
  tools: ClaudeTool[];
  signal?: AbortSignal;
}

/** Puerto: una llamada al modelo (un "turno" del bucle agéntico). */
export interface ModelGateway {
  complete(request: ModelTurnRequest, observer: AgentObserver): Promise<ClaudeMessage>;
}
