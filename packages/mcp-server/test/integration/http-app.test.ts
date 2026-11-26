import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { silentLogger } from '@muse-agent/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadServerConfig } from '../../src/main/config.js';
import { buildUseCases } from '../../src/main/container.js';
import { createHttpApp } from '../../src/main/http-app.js';

const TOKEN = 'test-token-0123456789';

describe('transporte Streamable HTTP', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const config = loadServerConfig({ NOTES_STORAGE: 'memory', MCP_HTTP_TOKEN: TOKEN });
    const app = createHttpApp(config, buildUseCases(config), silentLogger());
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => {
      server.once('listening', resolve);
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(
    () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
  );

  it('expone /healthz sin autenticación', async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    expect(res.status).toBe(200);
  });

  it('rechaza /mcp sin token y con Origin no permitido', async () => {
    const noToken = await fetch(`${baseUrl}/mcp`, { method: 'POST', body: '{}' });
    expect(noToken.status).toBe(401);

    const badOrigin = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', Authorization: `Bearer ${TOKEN}` },
      body: '{}',
    });
    expect(badOrigin.status).toBe(403);
  });

  it('un cliente MCP real lista tools con el token correcto', async () => {
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
    });
    const client = new Client({ name: 'http-test', version: '1.0.0' });
    await client.connect(transport);

    const { tools } = await client.listTools();

    expect(tools.length).toBe(7);
    await client.close();
  });
});
