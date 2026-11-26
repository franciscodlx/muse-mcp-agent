import type { ApprovalPolicy, ApprovalDecision, PendingToolCall } from '../../src/domain/approval.js';
import type { ToolDescriptor, ToolGateway, ToolOutcome } from '../../src/domain/tools.js';
import type {
  ClaudeContentBlock,
  ClaudeMessage,
  ModelGateway,
  ModelTurnRequest,
} from '../../src/application/model-gateway.js';

export function tool(name: string, readOnly = true): ToolDescriptor {
  return {
    name,
    description: `Tool ${name}`,
    inputSchema: { type: 'object', properties: {} },
    risk: { readOnly, destructive: false, openWorld: false },
  };
}

export function textBlock(text: string): ClaudeContentBlock {
  return { type: 'text', text, citations: null };
}

export function toolUse(id: string, name: string, input: unknown = {}): ClaudeContentBlock {
  return { type: 'tool_use', id, name, input };
}

export function message(
  stopReason: ClaudeMessage['stop_reason'],
  content: ClaudeContentBlock[],
): ClaudeMessage {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2, cache_creation_input_tokens: 0 },
  } as unknown as ClaudeMessage;
}

/** Modelo guionizado: devuelve las respuestas en orden y guarda una copia de cada petición. */
export class ScriptedModel implements ModelGateway {
  readonly requests: ModelTurnRequest[] = [];

  constructor(private readonly script: ClaudeMessage[]) {}

  async complete(request: ModelTurnRequest): Promise<ClaudeMessage> {
    this.requests.push({ ...request, messages: structuredClone(request.messages) });
    const next = this.script.shift();
    if (!next) throw new Error('ScriptedModel: no quedan respuestas');
    return next;
  }
}

export class FakeTools implements ToolGateway {
  readonly calls: { name: string; input: Record<string, unknown> }[] = [];

  constructor(
    private readonly descriptors: ToolDescriptor[],
    private readonly handler: (name: string, input: Record<string, unknown>) => Promise<ToolOutcome> = async (
      name,
    ) => ({ isError: false, content: [{ type: 'text', text: `ok ${name}` }] }),
  ) {}

  async listTools(): Promise<ToolDescriptor[]> {
    return [...this.descriptors];
  }
  async callTool(name: string, input: Record<string, unknown>): Promise<ToolOutcome> {
    this.calls.push({ name, input });
    return this.handler(name, input);
  }
  instructions(): string | undefined {
    return undefined;
  }
  async close(): Promise<void> {
    // nada que cerrar
  }
}

export class StaticApproval implements ApprovalPolicy {
  readonly reviewed: PendingToolCall[] = [];
  constructor(private readonly decision: ApprovalDecision = { approved: true }) {}
  async review(call: PendingToolCall): Promise<ApprovalDecision> {
    this.reviewed.push(call);
    return this.decision;
  }
}
