import { envBoolean, logLevel, parseEnv } from '@muse-agent/shared';
import { z } from 'zod';

const AgentEnv = z.object({
  // Claude API. La credencial la resuelve el SDK: ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN o `ant auth login`.
  CLAUDE_MODEL: z.string().default('claude-opus-5-5'),
  CLAUDE_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('high'),
  CLAUDE_MAX_TOKENS: z.coerce.number().int().min(1_024).max(128_000).default(64_000),
  CLAUDE_FALLBACKS: envBoolean.default(true),
  CLAUDE_SHOW_THINKING: envBoolean.default(true),
  CLAUDE_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),

  AGENT_MAX_ITERATIONS: z.coerce.number().int().min(1).max(200).default(25),
  AGENT_APPROVAL: z.enum(['never', 'writes', 'always']).default('writes'),
  AGENT_VERBOSE: envBoolean.default(false),

  // Conexión MCP
  MCP_TRANSPORT: z.enum(['stdio', 'http']).default('stdio'),
  MCP_SERVER_COMMAND: z.string().default('node'),
  /** Argumentos separados por espacios. Por defecto, el build de producción del servidor. */
  MCP_SERVER_ARGS: z
    .string()
    .default('packages/mcp-server/dist/main/stdio.js')
    .transform((value) => value.split(/\s+/).filter(Boolean)),
  MCP_SERVER_URL: z.url().default('http://127.0.0.1:3333/mcp'),
  MCP_HTTP_TOKEN: z.string().optional(),

  LOG_LEVEL: logLevel.default('warn'),
});

export type AgentConfig = z.infer<typeof AgentEnv>;

export function loadAgentConfig(env: Record<string, string | undefined> = process.env): AgentConfig {
  return parseEnv(AgentEnv, env);
}
