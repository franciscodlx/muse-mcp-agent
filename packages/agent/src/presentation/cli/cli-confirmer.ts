import type { Interface } from 'node:readline/promises';
import { styleText } from 'node:util';

import type { Confirmer } from '../../domain/approval.js';

/**
 * Pide confirmación por terminal. Las tool calls paralelas piden aprobación a la vez,
 * así que las preguntas se encolan: una cada vez.
 */
export class CliConfirmer implements Confirmer {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly rl: Interface) {}

  confirm(question: string): Promise<boolean> {
    const asked = this.queue.then(async () => {
      const answer = await this.rl.question(
        `${styleText('yellow', '?')} ${question} ${styleText('dim', '[s/N]')} `,
      );
      return /^(s|si|sí|y|yes)$/i.test(answer.trim());
    });
    this.queue = asked.catch(() => undefined);
    return asked;
  }
}
