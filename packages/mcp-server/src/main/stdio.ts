#!/usr/bin/env node
/**
 * Entrada stdio: el host (el agente, Claude Code, Claude Desktop…) lanza este proceso
 * y habla JSON-RPC por stdin/stdout. Todo log va a stderr.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createLogger, errorMessage, loadDotEnv } from '@muse-agent/shared';

import { createMcpServer } from '../presentation/mcp/create-server.js';
import { loadServerConfig } from './config.js';
import { buildUseCases } from './container.js';

async function main(): Promise<void> {
  loadDotEnv();
  const config = loadServerConfig();
  const logger = createLogger('mcp-server', config.LOG_LEVEL);

  const server = createMcpServer(buildUseCases(config), logger);
  await server.connect(new StdioServerTransport());
  logger.info({ muse: Boolean(config.MODEL_API_KEY), storage: config.NOTES_STORAGE }, 'MCP stdio listo');

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

main().catch((error: unknown) => {
  console.error(`[mcp-server] ${errorMessage(error)}`);
  process.exit(1);
});
