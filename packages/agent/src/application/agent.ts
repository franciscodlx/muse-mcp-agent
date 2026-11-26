import { errorMessage } from '@muse-agent/shared';

import type { ApprovalPolicy } from '../domain/approval.js';
import { addUsage, emptyUsage, type AgentObserver, type TokenUsage } from '../domain/events.js';
import { errorOutcome, type ToolDescriptor, type ToolGateway, type ToolOutcome } from '../domain/tools.js';
import type {
  ClaudeMessage,
  ClaudeMessageParam,
  ClaudeTool,
  ClaudeToolResultBlockParam,
  ClaudeToolUseBlock,
  ModelGateway,
} from './model-gateway.js';
import { echoableContent, previewOutcome, toClaudeTool, toToolResult } from './tool-mapping.js';

export type TurnStatus = 'completed' | 'refused' | 'max_tokens' | 'context_exceeded' | 'max_iterations';

export interface TurnResult {
  status: TurnStatus;
  /** Texto final del asistente en este turno. */
  text: string;
  iterations: number;
  toolCalls: number;
  usage: TokenUsage;
}

export interface AgentDependencies {
  model: ModelGateway;
  tools: ToolGateway;
  approval: ApprovalPolicy;
  systemPrompt: string;
  maxIterations: number;
  observer?: AgentObserver;
}

interface ToolCatalog {
  byName: Map<string, ToolDescriptor>;
  /** Ordenadas por nombre: un orden estable mantiene válida la caché de prompts. */
  claudeTools: ClaudeTool[];
}

/**
 * Bucle agéntico: modelo → tools → modelo … hasta que el modelo termina.
 *
 * Invariantes que mantiene:
 * - El historial es append-only (requisito del "preserved thinking" y del prompt caching).
 * - Toda `tool_use` del historial recibe su `tool_result`, aunque se deniegue, falle,
 *   se cancele o la respuesta se haya cortado: si no, la siguiente petición daría 400.
 * - Las tool calls paralelas se ejecutan concurrentemente y sus resultados viajan
 *   juntos en UN mensaje de usuario.
 */
export class Agent {
  private readonly history: ClaudeMessageParam[] = [];
  private readonly observer: AgentObserver;

  private constructor(
    private readonly deps: AgentDependencies,
    private readonly catalog: ToolCatalog,
  ) {
    this.observer = deps.observer ?? {};
  }

  static async create(deps: AgentDependencies): Promise<Agent> {
    const descriptors = (await deps.tools.listTools()).sort((a, b) => a.name.localeCompare(b.name));
    return new Agent(deps, {
      byName: new Map(descriptors.map((tool) => [tool.name, tool])),
      claudeTools: descriptors.map(toClaudeTool),
    });
  }

  get tools(): readonly ToolDescriptor[] {
    return [...this.catalog.byName.values()];
  }

  get messageCount(): number {
    return this.history.length;
  }

  reset(): void {
    this.history.length = 0;
  }

  async run(userInput: string, signal?: AbortSignal): Promise<TurnResult> {
    this.history.push({ role: 'user', content: userInput });

    let usage = emptyUsage();
    let toolCalls = 0;

    for (let iteration = 1; iteration <= this.deps.maxIterations; iteration++) {
      signal?.throwIfAborted();
      const message = await this.deps.model.complete(
        {
          system: this.deps.systemPrompt,
          messages: this.history,
          tools: this.catalog.claudeTools,
          ...(signal && { signal }),
        },
        this.observer,
      );
      usage = addUsage(usage, toUsage(message));

      const content = echoableContent(message.content);
      this.history.push({ role: 'assistant', content });
      const toolUses = content.filter((block): block is ClaudeToolUseBlock => block.type === 'tool_use');
      const finish = (status: TurnStatus): TurnResult => ({
        status,
        text: textOf(message),
        iterations: iteration,
        toolCalls,
        usage,
      });

      switch (message.stop_reason) {
        case 'tool_use': {
          toolCalls += toolUses.length;
          const results = await this.executeTools(toolUses, signal);
          this.history.push({ role: 'user', content: results });
          continue;
        }
        case 'pause_turn': // turno largo pausado por el servidor: se reenvía para que continúe
        case 'compaction':
          continue;
        case 'max_tokens':
          // Una tool_use cortada por max_tokens puede parsear como objeto parcial válido: no se ejecuta.
          this.closeDanglingToolUses(toolUses, 'No ejecutada: la respuesta se cortó por max_tokens.');
          return finish('max_tokens');
        case 'model_context_window_exceeded':
          this.closeDanglingToolUses(toolUses, 'No ejecutada: se llenó la ventana de contexto.');
          return finish('context_exceeded');
        case 'refusal':
          this.closeDanglingToolUses(toolUses, 'No ejecutada: el modelo rechazó la petición.');
          return finish('refused');
        case 'end_turn':
        case 'stop_sequence':
        case null:
          this.closeDanglingToolUses(toolUses, 'No ejecutada.');
          return finish('completed');
      }
    }

    return {
      status: 'max_iterations',
      text: `Se alcanzó el límite de ${this.deps.maxIterations} iteraciones sin terminar la tarea.`,
      iterations: this.deps.maxIterations,
      toolCalls,
      usage,
    };
  }

  // ---------------------------------------------------------------------------

  private executeTools(
    toolUses: ClaudeToolUseBlock[],
    signal?: AbortSignal,
  ): Promise<ClaudeToolResultBlockParam[]> {
    return Promise.all(
      toolUses.map(async (block) => {
        const input = isRecord(block.input) ? block.input : {};
        this.observer.onToolCall?.({ id: block.id, name: block.name, input });
        const startedAt = performance.now();

        const outcome = await this.executeTool(block, input, signal);

        this.observer.onToolResult?.({
          id: block.id,
          name: block.name,
          isError: outcome.isError,
          preview: previewOutcome(outcome),
          durationMs: Math.round(performance.now() - startedAt),
        });
        return toToolResult(block.id, outcome);
      }),
    );
  }

  private async executeTool(
    block: ClaudeToolUseBlock,
    input: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<ToolOutcome> {
    const tool = this.catalog.byName.get(block.name);
    if (!tool) return errorOutcome(`La herramienta "${block.name}" no existe.`);
    if (!isRecord(block.input)) return errorOutcome('Los argumentos deben ser un objeto JSON.');
    if (signal?.aborted) return errorOutcome('Cancelada por el usuario.');

    try {
      const decision = await this.deps.approval.review({ id: block.id, name: block.name, input, tool });
      if (!decision.approved) return errorOutcome(decision.reason);
      return await this.deps.tools.callTool(block.name, input, signal);
    } catch (error) {
      return errorOutcome(
        signal?.aborted ? 'Cancelada por el usuario.' : `Fallo al ejecutar: ${errorMessage(error)}`,
      );
    }
  }

  private closeDanglingToolUses(toolUses: ClaudeToolUseBlock[], reason: string): void {
    if (toolUses.length === 0) return;
    this.history.push({
      role: 'user',
      content: toolUses.map((block) => toToolResult(block.id, errorOutcome(reason))),
    });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(message: ClaudeMessage): string {
  return message.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('')
    .trim();
}

function toUsage(message: ClaudeMessage): TokenUsage {
  return {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
  };
}
