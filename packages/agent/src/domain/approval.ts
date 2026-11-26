import type { ToolDescriptor } from './tools.js';

export interface PendingToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  tool: ToolDescriptor;
}

export type ApprovalDecision = { approved: true } | { approved: false; reason: string };

/** Human-in-the-loop: decide si una tool call se ejecuta. */
export interface ApprovalPolicy {
  review(call: PendingToolCall): Promise<ApprovalDecision>;
}

/** Puerto para preguntar al humano (la CLI lo implementa con readline). */
export interface Confirmer {
  confirm(question: string): Promise<boolean>;
}

/**
 * - `never`:  ejecuta todo sin preguntar.
 * - `writes`: pregunta antes de cualquier tool que no sea de solo lectura (recomendado).
 * - `always`: pregunta antes de cada tool.
 */
export type ApprovalMode = 'never' | 'writes' | 'always';

export class RiskBasedApproval implements ApprovalPolicy {
  constructor(
    private readonly mode: ApprovalMode,
    private readonly confirmer: Confirmer,
  ) {}

  async review(call: PendingToolCall): Promise<ApprovalDecision> {
    if (!this.needsConfirmation(call.tool)) return { approved: true };

    const label = call.tool.risk.destructive ? 'DESTRUCTIVA' : 'con efectos';
    const approved = await this.confirmer.confirm(`¿Ejecutar ${call.name} (${label})?`);
    return approved ? { approved: true } : { approved: false, reason: 'El usuario denegó la ejecución.' };
  }

  private needsConfirmation(tool: ToolDescriptor): boolean {
    switch (this.mode) {
      case 'never':
        return false;
      case 'always':
        return true;
      case 'writes':
        return !tool.risk.readOnly;
    }
  }
}
