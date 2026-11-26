import type { Interface } from 'node:readline/promises';
import { styleText } from 'node:util';

import Anthropic from '@anthropic-ai/sdk';
import { errorMessage } from '@muse-agent/shared';

import type { Agent, TurnResult } from '../../application/agent.js';
import { formatUsage, type TerminalRenderer } from './terminal-renderer.js';

const HELP = `Comandos:
  /tools   lista las herramientas disponibles
  /reset   empieza una conversación nueva
  /help    muestra esta ayuda
  /exit    sale (también Ctrl+D)
Ctrl+C cancela la respuesta en curso.`;

const STATUS_NOTES: Record<TurnResult['status'], string | null> = {
  completed: null,
  refused: 'El modelo rechazó la petición. Reformúlala.',
  max_tokens: 'La respuesta se cortó por límite de tokens (CLAUDE_MAX_TOKENS).',
  context_exceeded: 'Se llenó la ventana de contexto. Usa /reset para empezar una conversación nueva.',
  max_iterations: 'Se alcanzó el límite de iteraciones (AGENT_MAX_ITERATIONS).',
};

/** Traduce errores de la API a mensajes accionables (por tipo, nunca por texto). */
export function describeError(error: unknown): string {
  if (
    error instanceof Anthropic.AuthenticationError ||
    (error instanceof Anthropic.AnthropicError && /authentication method/i.test(error.message))
  ) {
    return 'Credenciales de Anthropic inválidas: define ANTHROPIC_API_KEY o ejecuta `ant auth login`.';
  }
  if (error instanceof Anthropic.RateLimitError)
    return 'Límite de peticiones de la Claude API. Espera y reintenta.';
  if (error instanceof Anthropic.BadRequestError)
    return `Petición inválida a la Claude API: ${error.message}`;
  if (error instanceof Anthropic.APIConnectionError) return 'No se pudo conectar con la Claude API.';
  if (error instanceof Anthropic.APIError) return `Claude API (${error.status ?? '?'}): ${error.message}`;
  return errorMessage(error);
}

export class Repl {
  private current: AbortController | null = null;

  constructor(
    private readonly agent: Agent,
    private readonly rl: Interface,
    private readonly renderer: TerminalRenderer,
    private readonly banner: string,
  ) {}

  async start(): Promise<void> {
    console.log(this.banner);
    console.log(styleText('dim', 'Escribe /help para ver los comandos.\n'));

    this.rl.on('SIGINT', () => {
      if (this.current) {
        this.current.abort();
        return;
      }
      this.rl.close();
    });

    for (;;) {
      let line: string;
      try {
        line = (await this.rl.question(styleText('bold', '› '))).trim();
      } catch {
        return; // readline cerrado (Ctrl+D / Ctrl+C sin turno en curso)
      }
      if (!line) continue;
      if (line.startsWith('/')) {
        if (!this.command(line)) return;
        continue;
      }
      await this.turn(line);
    }
  }

  /** Ejecuta un turno completo. Devuelve el resultado o `null` si falló/se canceló. */
  async turn(input: string): Promise<TurnResult | null> {
    this.current = new AbortController();
    try {
      const result = await this.agent.run(input, this.current.signal);
      this.renderer.endTurn();
      const note = STATUS_NOTES[result.status];
      if (note) console.log(styleText('yellow', `⚠ ${note}`));
      console.log(
        styleText(
          'dim',
          `\n[${result.iterations} llamadas al modelo · ${result.toolCalls} tools · ${formatUsage(result.usage)}]\n`,
        ),
      );
      return result;
    } catch (error) {
      this.renderer.endTurn();
      if (this.current.signal.aborted) console.log(styleText('yellow', '\n⏹ Cancelado.\n'));
      else console.error(styleText('red', `\n✗ ${describeError(error)}\n`));
      return null;
    } finally {
      this.current = null;
    }
  }

  /** Devuelve `false` si hay que salir. */
  private command(line: string): boolean {
    switch (line.split(/\s+/)[0] ?? '') {
      case '/exit':
      case '/quit':
        return false;
      case '/reset':
        this.agent.reset();
        console.log(styleText('dim', 'Conversación reiniciada.\n'));
        return true;
      case '/tools':
        for (const tool of this.agent.tools) {
          const tag = tool.risk.readOnly ? 'lectura' : tool.risk.destructive ? 'destructiva' : 'escritura';
          console.log(
            `  ${styleText('cyan', tool.name.padEnd(22))} ${styleText('dim', `[${tag}]`)} ${tool.title ?? ''}`,
          );
        }
        console.log();
        return true;
      case '/help':
        console.log(`${HELP}\n`);
        return true;
      default:
        console.log(styleText('yellow', `Comando desconocido. ${HELP}\n`));
        return true;
    }
  }
}
