import type { ToolDescriptor, ToolOutcome } from '../domain/tools.js';
import type { ClaudeContentBlock, ClaudeTool, ClaudeToolResultBlockParam } from './model-gateway.js';

/** Límite de texto por resultado de tool que mandamos al modelo (protege la ventana de contexto). */
export const MAX_TOOL_RESULT_CHARS = 50_000;

const CLAUDE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
type ClaudeImageType = (typeof CLAUDE_IMAGE_TYPES)[number];
const isClaudeImageType = (mime: string): mime is ClaudeImageType =>
  (CLAUDE_IMAGE_TYPES as readonly string[]).includes(mime);

/** MCP tool → tool de la Claude API. */
export function toClaudeTool(tool: ToolDescriptor): ClaudeTool {
  const { $schema: _ignored, ...schema } = tool.inputSchema;
  return {
    name: tool.name,
    description: tool.description,
    input_schema: { type: 'object', ...schema },
    // Los argumentos llegan en streaming según se generan. La validación la hace el
    // servidor MCP contra su schema y devuelve isError si no cuadra.
    eager_input_streaming: true,
  };
}

function truncate(text: string): string {
  if (text.length <= MAX_TOOL_RESULT_CHARS) return text;
  return `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n…[truncado: ${text.length - MAX_TOOL_RESULT_CHARS} caracteres omitidos]`;
}

/** Resultado de una tool (dominio) → bloque `tool_result` para Claude. */
export function toToolResult(toolUseId: string, outcome: ToolOutcome): ClaudeToolResultBlockParam {
  const content: Exclude<ClaudeToolResultBlockParam['content'], string | undefined> = outcome.content.map(
    (part) => {
      if (part.type === 'text') return { type: 'text', text: truncate(part.text) };
      if (isClaudeImageType(part.mimeType)) {
        return { type: 'image', source: { type: 'base64', media_type: part.mimeType, data: part.data } };
      }
      return { type: 'text', text: `[imagen ${part.mimeType} omitida: formato no soportado por Claude]` };
    },
  );

  return {
    type: 'tool_result',
    tool_use_id: toolUseId,
    content: content.length > 0 ? content : [{ type: 'text', text: '(sin contenido)' }],
    ...(outcome.isError && { is_error: true }),
  };
}

/** Texto plano de un resultado, para mostrar en la UI. */
export function previewOutcome(outcome: ToolOutcome, max = 300): string {
  const text = outcome.content
    .map((part) => (part.type === 'text' ? part.text : `[${part.mimeType}]`))
    .join(' ');
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

const DROPPED_BEFORE_FALLBACK = new Set(['thinking', 'redacted_thinking', 'tool_use', 'server_tool_use']);

/**
 * Contenido del asistente tal como hay que reenviarlo en el historial.
 *
 * Normalmente es el contenido íntegro (los bloques `thinking` se devuelven sin tocar).
 * Excepción: si un fallback de servidor cambió de modelo a mitad de respuesta, los
 * bloques de razonamiento y tool_use ANTERIORES al último bloque `fallback` se omiten
 * (el bloque `fallback` se conserva en su sitio). Las tool_use omitidas no se ejecutan.
 */
export function echoableContent(content: ClaudeContentBlock[]): ClaudeContentBlock[] {
  const boundary = content.findLastIndex((block) => block.type === 'fallback');
  if (boundary <= 0) return content;
  return content.filter((block, index) => index >= boundary || !DROPPED_BEFORE_FALLBACK.has(block.type));
}
