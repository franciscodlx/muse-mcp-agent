/**
 * App Express para el transporte Streamable HTTP (modo stateless): un servidor MCP por petición.
 */
import { timingSafeEqual } from 'node:crypto';

import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Logger } from '@muse-agent/shared';
import express, { type NextFunction, type Request, type Response } from 'express';

import type { UseCases } from '../application/index.js';
import { createMcpServer, SERVER_INFO } from '../presentation/mcp/create-server.js';
import type { ServerConfig } from './config.js';

/** El spec MCP exige validar Origin en HTTP (protección contra DNS rebinding). */
function originGuard(allowed: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.header('origin');
    if (!origin) {
      next();
      return;
    }
    const host = origin.replace(/:\d+$/, '');
    if (allowed.includes(origin) || allowed.includes(host)) {
      next();
      return;
    }
    res.status(403).json({ error: 'origin_not_allowed' });
  };
}

function bearerGuard(token: string | undefined) {
  const expected = token ? Buffer.from(`Bearer ${token}`) : null;
  return (req: Request, res: Response, next: NextFunction) => {
    if (!expected) {
      next();
      return;
    }
    const received = Buffer.from(req.header('authorization') ?? '');
    if (received.length === expected.length && timingSafeEqual(received, expected)) {
      next();
      return;
    }
    res.status(401).json({ error: 'unauthorized' });
  };
}

export function createHttpApp(config: ServerConfig, useCases: UseCases, logger: Logger): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok', server: SERVER_INFO });
  });

  const mcp = express.Router();
  mcp.use(originGuard(config.MCP_ALLOWED_ORIGINS), bearerGuard(config.MCP_HTTP_TOKEN));

  mcp.post('/', async (req, res) => {
    const server = createMcpServer(useCases, logger);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      logger.error({ err: error }, 'error atendiendo /mcp');
      if (!res.headersSent) {
        res
          .status(500)
          .json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
      }
    }
  });

  // En modo stateless no hay stream SSE de servidor ni sesiones que cerrar.
  mcp.all('/', (_req, res) => {
    res
      .status(405)
      .set('Allow', 'POST')
      .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  });

  app.use('/mcp', mcp);
  return app;
}
