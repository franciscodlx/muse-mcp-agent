export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export const emptyUsage = (): TokenUsage => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  };
}

/**
 * Observador del ciclo del agente (patrón Observer). La presentación lo implementa
 * para pintar en la terminal; los tests, para registrar eventos. Todos opcionales.
 */
export interface AgentObserver {
  onThinkingDelta?(delta: string): void;
  onTextDelta?(delta: string): void;
  onToolCall?(call: { id: string; name: string; input: Record<string, unknown> }): void;
  onToolResult?(result: {
    id: string;
    name: string;
    isError: boolean;
    preview: string;
    durationMs: number;
  }): void;
  onModelResponse?(info: {
    model: string;
    stopReason: string | null;
    usage: TokenUsage;
    fallbackUsed: boolean;
  }): void;
  onRetry?(reason: string): void;
}
