import { describe, expect, it } from 'vitest';

import { RiskBasedApproval, type Confirmer } from '../../src/domain/approval.js';
import { tool } from '../support/fakes.js';

class RecordingConfirmer implements Confirmer {
  readonly asked: string[] = [];
  constructor(private readonly answer: boolean) {}
  async confirm(question: string): Promise<boolean> {
    this.asked.push(question);
    return this.answer;
  }
}

const call = (readOnly: boolean, destructive = false) => ({
  id: '1',
  name: 'x',
  input: {},
  tool: { ...tool('x', readOnly), risk: { readOnly, destructive, openWorld: false } },
});

describe('RiskBasedApproval', () => {
  it('modo "writes": no pregunta por lecturas y sí por escrituras', async () => {
    const confirmer = new RecordingConfirmer(false);
    const policy = new RiskBasedApproval('writes', confirmer);

    expect(await policy.review(call(true))).toEqual({ approved: true });
    expect(await policy.review(call(false, true))).toMatchObject({ approved: false });
    expect(confirmer.asked).toEqual(['¿Ejecutar x (DESTRUCTIVA)?']);
  });

  it('modo "never" nunca pregunta; modo "always" siempre', async () => {
    const confirmer = new RecordingConfirmer(true);

    await new RiskBasedApproval('never', confirmer).review(call(false));
    expect(confirmer.asked).toHaveLength(0);

    expect(await new RiskBasedApproval('always', confirmer).review(call(true))).toEqual({ approved: true });
    expect(confirmer.asked).toHaveLength(1);
  });
});
