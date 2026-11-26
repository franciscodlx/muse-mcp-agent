#!/usr/bin/env node
/**
 * Entrada Streamable HTTP: para desplegar el servidor y conectarlo desde varios hosts por URL.
 */
import { createLogger, errorMessage, loadDotEnv } from '@muse-agent/shared';

import { loadServerConfig } from './config.js';
import { buildUseCases } from './container.js';
import { createHttpApp } from './http-app.js';

function main(): void {
  loadDotEnv();
  const config = loadServerConfig();
  const logger = createLogger('mcp-server-http', config.LOG_LEVEL);
  const app = createHttpApp(config, buildUseCases(config), logger);

  const httpServer = app.listen(config.MCP_HTTP_PORT, config.MCP_HTTP_HOST, () => {
    logger.info(
      {
        url: `http://${config.MCP_HTTP_HOST}:${config.MCP_HTTP_PORT}/mcp`,
        auth: Boolean(config.MCP_HTTP_TOKEN),
      },
      'MCP HTTP escuchando',
    );
  });

  const shutdown = () => httpServer.close(() => process.exit(0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

try {
  main();
} catch (error) {
  console.error(`[mcp-server-http] ${errorMessage(error)}`);
  process.exit(1);
}
