import { styleText } from 'node:util';

import type { AgentObserver, TokenUsage } from '../../domain/events.js';

type Mode = 'idle' | 'thinking' | 'text';

/** Pinta en la terminal los eventos del agente (implementa el Observer del dominio). */
export class TerminalRenderer implements AgentObserver {
  private mode: Mode = 'idle';

  constructor(
    private readonly out: NodeJS.WritableStream = process.stdout,
    private readonly verbose = false,
  ) {}

  onThinkingDelta(delta: string): void {
    if (!delta) return;
    this.switchTo('thinking');
    this.out.write(styleText(['dim', 'italic'], delta));
  }

  onTextDelta(delta: string): void {
    this.switchTo('text');
    this.out.write(delta);
  }

  onToolCall(call: { name: string; input: Record<string, unknown> }): void {
    this.switchTo('idle');
    const args = JSON.stringify(call.input);
    const shown = args.length > 160 ? `${args.slice(0, 160)}…` : args;
    this.out.write(`${styleText('cyan', `⚙ ${call.name}`)} ${styleText('dim', shown)}\n`);
  }

  onToolResult(result: { name: string; isError: boolean; preview: string; durationMs: number }): void {
    const icon = result.isError ? styleText('red', '✗') : styleText('green', '✓');
    const preview = result.preview.length > 200 ? `${result.preview.slice(0, 200)}…` : result.preview;
    this.out.write(
      `  ${icon} ${styleText('dim', `${result.name} · ${result.durationMs} ms · ${preview}`)}\n`,
    );
  }

  onModelResponse(info: {
    model: string;
    stopReason: string | null;
    usage: TokenUsage;
    fallbackUsed: boolean;
  }): void {
    if (info.fallbackUsed) {
      this.switchTo('idle');
      this.out.write(styleText('yellow', `↪ respondió el modelo de respaldo ${info.model}\n`));
    }
    if (this.verbose) {
      this.switchTo('idle');
      this.out.write(
        styleText('dim', `· ${info.model} · stop=${info.stopReason ?? '-'} · ${formatUsage(info.usage)}\n`),
      );
    }
  }

  onRetry(reason: string): void {
    this.switchTo('idle');
    this.out.write(styleText('yellow', `↻ ${reason}\n`));
  }

  /** Cierra la línea en curso al terminar un turno. */
  endTurn(): void {
    this.switchTo('idle');
  }

  private switchTo(next: Mode): void {
    if (this.mode === next) return;
    if (this.mode !== 'idle') this.out.write('\n');
    if (next === 'thinking') this.out.write(styleText('dim', '💭 '));
    this.mode = next;
  }
}

export function formatUsage(usage: TokenUsage): string {
  const cache = usage.cacheReadTokens ? ` (caché: ${usage.cacheReadTokens})` : '';
  return `in ${usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens}${cache} · out ${usage.outputTokens}`;
}
