import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js';
import { errorMessage, type Logger } from '@muse-agent/shared';

import {
  errorOutcome,
  type ToolContent,
  type ToolDescriptor,
  type ToolGateway,
  type ToolOutcome,
} from '../../domain/tools.js';

export type McpConnection =
  | { kind: 'stdio'; command: string; args: string[]; cwd?: string; env?: Record<string, string> }
  | { kind: 'http'; url: string; token?: string };

const CLIENT_INFO = { name: 'muse-studio-agent', version: '0.1.0' };
/** Generar una imagen puede tardar; el resto de tools responde en milisegundos. */
const TOOL_TIMEOUT_MS = 180_000;

/**
 * Variables que se pasan al proceso hijo del servidor MCP (stdio). El SDK solo hereda
 * un entorno mínimo (PATH, HOME…); aquí añadimos lo que el servidor necesita y
 * NADA más: la clave de Anthropic no sale de este proceso.
 */
const FORWARDED_ENV = /^(MODEL_API_KEY|MUSE_|DATA_DIR$|NOTES_STORAGE$|LOG_LEVEL$)/;

export function forwardedEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const forwarded: Record<string, string> = { ...getDefaultEnvironment() };
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && FORWARDED_ENV.test(key)) forwarded[key] = value;
  }
  return forwarded;
}

function createTransport(connection: McpConnection): Transport {
  if (connection.kind === 'stdio') {
    return new StdioClientTransport({
      command: connection.command,
      args: connection.args,
      env: connection.env ?? forwardedEnv(),
      stderr: 'inherit',
      ...(connection.cwd && { cwd: connection.cwd }),
    });
  }
  return new StreamableHTTPClientTransport(new URL(connection.url), {
    ...(connection.token && { requestInit: { headers: { Authorization: `Bearer ${connection.token}` } } }),
  });
}

/** Adaptador MCP → `ToolGateway`. Traduce tools y resultados al modelo del dominio. */
export class McpToolGateway implements ToolGateway {
  private constructor(
    private readonly client: Client,
    private readonly logger: Logger,
  ) {}

  static async connect(connection: McpConnection, logger: Logger): Promise<McpToolGateway> {
    const client = new Client(CLIENT_INFO);
    await client.connect(createTransport(connection));
    const server = client.getServerVersion();
    logger.info({ server, transport: connection.kind }, 'conectado al servidor MCP');
    return new McpToolGateway(client, logger);
  }

  serverName(): string {
    const info = this.client.getServerVersion();
    return info ? `${info.name}@${info.version}` : 'desconocido';
  }

  instructions(): string | undefined {
    return this.client.getInstructions();
  }

  async listTools(): Promise<ToolDescriptor[]> {
    const tools: Tool[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.client.listTools(cursor ? { cursor } : {});
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);
    return tools.map(toDescriptor);
  }

  async callTool(name: string, input: Record<string, unknown>, signal?: AbortSignal): Promise<ToolOutcome> {
    try {
      const result = (await this.client.callTool({ name, arguments: input }, undefined, {
        timeout: TOOL_TIMEOUT_MS,
        ...(signal && { signal }),
      })) as CallToolResult;
      return toOutcome(result);
    } catch (error) {
      // Errores de protocolo (argumentos inválidos, timeout…): se devuelven al modelo para que corrija.
      this.logger.warn({ tool: name, err: error }, 'tool call falló a nivel de protocolo');
      return errorOutcome(`Error MCP: ${errorMessage(error)}`);
    }
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

function toDescriptor(tool: Tool): ToolDescriptor {
  const annotations = tool.annotations ?? {};
  // Sin anotaciones asumimos lo peor (como hace el spec): con efectos y abierta al exterior.
  return {
    name: tool.name,
    description: tool.description ?? tool.title ?? tool.name,
    inputSchema: tool.inputSchema,
    risk: {
      readOnly: annotations.readOnlyHint ?? false,
      destructive: annotations.destructiveHint ?? !(annotations.readOnlyHint ?? false),
      openWorld: annotations.openWorldHint ?? true,
    },
    ...((tool.title ?? annotations.title) && { title: tool.title ?? annotations.title }),
  };
}

function toOutcome(result: CallToolResult): ToolOutcome {
  const content: ToolContent[] = result.content.map((part): ToolContent => {
    switch (part.type) {
      case 'text':
        return { type: 'text', text: part.text };
      case 'image':
        return { type: 'image', data: part.data, mimeType: part.mimeType };
      case 'resource_link':
        return { type: 'text', text: `[recurso] ${part.uri}${part.mimeType ? ` (${part.mimeType})` : ''}` };
      case 'resource':
        return 'text' in part.resource
          ? { type: 'text', text: part.resource.text }
          : { type: 'text', text: `[recurso binario] ${part.resource.uri}` };
      case 'audio':
        return { type: 'text', text: `[audio ${part.mimeType} omitido]` };
    }
  });

  if (content.length === 0 && result.structuredContent) {
    content.push({ type: 'text', text: JSON.stringify(result.structuredContent) });
  }
  return { isError: result.isError ?? false, content };
}
