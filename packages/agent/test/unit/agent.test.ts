import { describe, expect, it } from 'vitest';

import { Agent } from '../../src/application/agent.js';
import type { ClaudeMessageParam } from '../../src/application/model-gateway.js';
import {
  FakeTools,
  message,
  ScriptedModel,
  StaticApproval,
  textBlock,
  tool,
  toolUse,
} from '../support/fakes.js';

async function agentWith(
  model: ScriptedModel,
  tools = new FakeTools([tool('b_tool'), tool('a_tool')]),
  approval = new StaticApproval(),
) {
  const agent = await Agent.create({ model, tools, approval, systemPrompt: 'sys', maxIterations: 5 });
  return { agent, tools, approval };
}

/** Comprueba la invariante: cada tool_use tiene su tool_result en el mensaje siguiente. */
function expectEveryToolUseAnswered(history: ClaudeMessageParam[]) {
  history.forEach((msg, i) => {
    if (msg.role !== 'assistant' || typeof msg.content === 'string') return;
    const ids = msg.content.flatMap((b) => (b.type === 'tool_use' ? [b.id] : []));
    if (ids.length === 0) return;
    const next = history[i + 1]?.content;
    const answered = Array.isArray(next)
      ? next.flatMap((b) => (b.type === 'tool_result' ? [b.tool_use_id] : []))
      : [];
    expect(answered.sort()).toEqual(ids.sort());
  });
}

describe('Agent', () => {
  it('responde sin tools cuando el modelo termina directamente', async () => {
    const model = new ScriptedModel([message('end_turn', [textBlock('Hola!')])]);
    const { agent } = await agentWith(model);

    const result = await agent.run('hola');

    expect(result).toMatchObject({ status: 'completed', text: 'Hola!', iterations: 1, toolCalls: 0 });
    expect(result.usage).toEqual({
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 2,
      cacheWriteTokens: 0,
    });
  });

  it('envía las tools ordenadas por nombre (estabilidad de la caché de prompts)', async () => {
    const model = new ScriptedModel([message('end_turn', [textBlock('ok')])]);
    const { agent } = await agentWith(model);

    await agent.run('x');

    expect(model.requests[0]!.tools.map((t) => t.name)).toEqual(['a_tool', 'b_tool']);
    expect(model.requests[0]!.tools[0]).toMatchObject({ eager_input_streaming: true });
  });

  it('ejecuta tool calls paralelas y devuelve todos los resultados en UN mensaje', async () => {
    const model = new ScriptedModel([
      message('tool_use', [toolUse('t1', 'a_tool', { q: 1 }), toolUse('t2', 'b_tool')]),
      message('end_turn', [textBlock('listo')]),
    ]);
    const { agent, tools } = await agentWith(model);

    const result = await agent.run('usa tools');

    expect(result).toMatchObject({ status: 'completed', text: 'listo', iterations: 2, toolCalls: 2 });
    expect(tools.calls).toEqual([
      { name: 'a_tool', input: { q: 1 } },
      { name: 'b_tool', input: {} },
    ]);
    const secondRequest = model.requests[1]!.messages;
    const toolResultsMsg = secondRequest.at(-1)!;
    expect(toolResultsMsg.role).toBe('user');
    expect(toolResultsMsg.content).toHaveLength(2);
    expectEveryToolUseAnswered(secondRequest);
  });

  it('devuelve un error al modelo (no lanza) si la tool no existe o el usuario la deniega', async () => {
    const model = new ScriptedModel([
      message('tool_use', [toolUse('t1', 'inventada'), toolUse('t2', 'a_tool')]),
      message('end_turn', [textBlock('vale')]),
    ]);
    const approval = new StaticApproval({ approved: false, reason: 'denegada' });
    const { agent, tools } = await agentWith(model, undefined, approval);

    await agent.run('x');

    expect(tools.calls).toHaveLength(0);
    const results = model.requests[1]!.messages.at(-1)!.content;
    expect(results).toEqual([
      expect.objectContaining({ tool_use_id: 't1', is_error: true }),
      expect.objectContaining({
        tool_use_id: 't2',
        is_error: true,
        content: [{ type: 'text', text: 'denegada' }],
      }),
    ]);
  });

  it('no ejecuta tools truncadas por max_tokens pero deja el historial válido', async () => {
    const model = new ScriptedModel([
      message('max_tokens', [toolUse('t1', 'a_tool', { parcial: true })]),
      message('end_turn', [textBlock('siguiente')]),
    ]);
    const { agent, tools } = await agentWith(model);

    const first = await agent.run('x');
    await agent.run('sigue');

    expect(first.status).toBe('max_tokens');
    expect(tools.calls).toHaveLength(0);
    expectEveryToolUseAnswered(model.requests[1]!.messages);
  });

  it('se detiene en maxIterations', async () => {
    const loop = () => message('tool_use', [toolUse(`t${Math.random()}`, 'a_tool')]);
    const model = new ScriptedModel(Array.from({ length: 5 }, loop));
    const { agent } = await agentWith(model);

    const result = await agent.run('bucle');

    expect(result).toMatchObject({ status: 'max_iterations', iterations: 5 });
  });

  it('mantiene el historial entre turnos y lo vacía con reset()', async () => {
    const model = new ScriptedModel([
      message('end_turn', [textBlock('1')]),
      message('end_turn', [textBlock('2')]),
    ]);
    const { agent } = await agentWith(model);

    await agent.run('uno');
    await agent.run('dos');
    expect(model.requests[1]!.messages).toHaveLength(3);

    agent.reset();
    expect(agent.messageCount).toBe(0);
  });

  it('respeta la cancelación antes de llamar al modelo', async () => {
    const model = new ScriptedModel([]);
    const { agent } = await agentWith(model);
    const controller = new AbortController();
    controller.abort();

    await expect(agent.run('x', controller.signal)).rejects.toThrow();
    expect(model.requests).toHaveLength(0);
  });
});
