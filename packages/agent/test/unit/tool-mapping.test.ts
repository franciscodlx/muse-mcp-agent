import { describe, expect, it } from 'vitest';

import {
  echoableContent,
  MAX_TOOL_RESULT_CHARS,
  toClaudeTool,
  toToolResult,
} from '../../src/application/tool-mapping.js';
import type { ClaudeContentBlock } from '../../src/application/model-gateway.js';
import { textBlock, tool, toolUse } from '../support/fakes.js';

describe('toClaudeTool', () => {
  it('quita $schema y activa eager_input_streaming', () => {
    const claude = toClaudeTool({
      ...tool('x'),
      inputSchema: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        properties: { a: {} },
      },
    });

    expect(claude).toEqual({
      name: 'x',
      description: 'Tool x',
      input_schema: { type: 'object', properties: { a: {} } },
      eager_input_streaming: true,
    });
  });
});

describe('toToolResult', () => {
  it('mapea texto e imágenes y marca errores', () => {
    const result = toToolResult('id1', {
      isError: true,
      content: [
        { type: 'text', text: 'hola' },
        { type: 'image', data: 'AAAA', mimeType: 'image/png' },
        { type: 'image', data: 'BBBB', mimeType: 'image/tiff' },
      ],
    });

    expect(result).toEqual({
      type: 'tool_result',
      tool_use_id: 'id1',
      is_error: true,
      content: [
        { type: 'text', text: 'hola' },
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
        { type: 'text', text: expect.stringContaining('no soportado') as string },
      ],
    });
  });

  it('trunca resultados enormes para proteger el contexto', () => {
    const result = toToolResult('id', {
      isError: false,
      content: [{ type: 'text', text: 'x'.repeat(MAX_TOOL_RESULT_CHARS + 10) }],
    });
    const [first] = result.content as { text: string }[];
    expect(first!.text).toMatch(/truncado: 10 caracteres/);
  });
});

describe('echoableContent', () => {
  const thinking = { type: 'thinking', thinking: '', signature: 's' } as ClaudeContentBlock;
  const fallback = {
    type: 'fallback',
    from: { model: 'a' },
    to: { model: 'b' },
  } as unknown as ClaudeContentBlock;

  it('sin fallback devuelve el contenido intacto', () => {
    const content = [thinking, textBlock('hola'), toolUse('t', 'x')];
    expect(echoableContent(content)).toBe(content);
  });

  it('tras un fallback a mitad de respuesta omite thinking/tool_use previos y conserva el bloque fallback', () => {
    const after = toolUse('t2', 'x');
    const content = [thinking, textBlock('parcial'), toolUse('t1', 'x'), fallback, thinking, after];

    expect(echoableContent(content).map((b) => b.type)).toEqual(['text', 'fallback', 'thinking', 'tool_use']);
    expect(echoableContent(content).at(-1)).toBe(after);
  });
});
