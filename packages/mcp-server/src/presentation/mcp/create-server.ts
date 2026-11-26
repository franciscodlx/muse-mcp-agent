import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Logger } from '@muse-agent/shared';

import type { UseCases } from '../../application/index.js';
import { registerPrompts } from './prompts/prompts.js';
import { registerResources } from './resources/resources.js';
import { registerMuseTools } from './tools/muse-tools.js';
import { registerNoteTools } from './tools/notes-tools.js';

export const SERVER_INFO = { name: 'muse-studio', version: '0.1.0' } as const;

const INSTRUCTIONS = `Servidor "muse-studio": memoria persistente (notas) y capacidades creativas de Meta Muse.
- notes_*: memoria entre sesiones. notes_search antes de notes_get: los ids no se pueden adivinar.
- muse_generate_image guarda la imagen y devuelve un image_id; muse_describe_image puede verificarla.
- muse_ask consulta a otro modelo (Muse Spark) que no ve esta conversación.`;

/**
 * Fábrica del servidor MCP. Sin estado propio: todo llega por `useCases`,
 * así se puede crear una instancia por sesión/petición (HTTP) o una sola (stdio).
 */
export function createMcpServer(useCases: UseCases, logger: Logger): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions: INSTRUCTIONS,
    capabilities: { logging: {} },
  });

  registerNoteTools(server, useCases.notes, logger);
  registerMuseTools(server, useCases.creative, logger);
  registerResources(server, useCases);
  registerPrompts(server);

  return server;
}
