/**
 * Modelo de herramientas del agente, independiente de MCP y de Anthropic.
 * Infraestructura traduce MCP → estos tipos; aplicación traduce estos tipos → Claude API.
 */

export interface ToolRisk {
  /** No tiene efectos secundarios. */
  readOnly: boolean;
  /** Borra o sobrescribe datos. */
  destructive: boolean;
  /** Habla con sistemas externos (APIs, web). */
  openWorld: boolean;
}

export interface ToolDescriptor {
  name: string;
  title?: string;
  description: string;
  /** JSON Schema (type: object) de los argumentos. */
  inputSchema: Record<string, unknown>;
  risk: ToolRisk;
}

export type ToolContent = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

export interface ToolOutcome {
  isError: boolean;
  content: ToolContent[];
}

/** Puerto: de dónde salen las herramientas (hoy un servidor MCP; mañana, varios). */
export interface ToolGateway {
  listTools(): Promise<ToolDescriptor[]>;
  callTool(name: string, input: Record<string, unknown>, signal?: AbortSignal): Promise<ToolOutcome>;
  /** Instrucciones que el servidor publica para el modelo (campo `instructions` de MCP). */
  instructions(): string | undefined;
  close(): Promise<void>;
}

export const errorOutcome = (text: string): ToolOutcome => ({
  isError: true,
  content: [{ type: 'text', text }],
});
