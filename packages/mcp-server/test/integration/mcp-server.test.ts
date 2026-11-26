import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { silentLogger } from '@muse-agent/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadServerConfig } from '../../src/main/config.js';
import { buildUseCases } from '../../src/main/container.js';
import { createMcpServer } from '../../src/presentation/mcp/create-server.js';
import { FakeAdvisor, FakeImageAnalyzer, FakeImageGenerator } from '../support/fakes.js';

/** Prueba de punta a punta del protocolo: cliente MCP real ↔ servidor real, transporte en memoria. */
describe('servidor MCP muse-studio', () => {
  let dataDir: string;
  let client: Client;
  let generator: FakeImageGenerator;
  let analyzer: FakeImageAnalyzer;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'mcp-'));
    generator = new FakeImageGenerator();
    analyzer = new FakeImageAnalyzer();
    const config = loadServerConfig({ DATA_DIR: dataDir, NOTES_STORAGE: 'memory' });
    const useCases = buildUseCases(config, { advisor: new FakeAdvisor(), generator, analyzer });
    const server = createMcpServer(useCases, silentLogger());

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-client', version: '1.0.0' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterEach(async () => {
    await client.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  const call = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as CallToolResult;

  it('expone las tools con anotaciones y schemas de salida', async () => {
    const { tools } = await client.listTools();

    expect(tools.map((t) => t.name).sort()).toEqual([
      'muse_ask',
      'muse_describe_image',
      'muse_generate_image',
      'notes_create',
      'notes_delete',
      'notes_get',
      'notes_search',
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint, tool.name).toBeTypeOf('boolean');
      expect(tool.outputSchema, tool.name).toBeDefined();
      expect(tool.description?.length, tool.name).toBeGreaterThan(40);
    }
    expect(tools.find((t) => t.name === 'notes_delete')?.annotations?.destructiveHint).toBe(true);
  });

  it('ciclo completo de notas: crear → buscar → leer → borrar', async () => {
    const created = await call('notes_create', {
      title: 'Estilo',
      body: 'Minimalista, azul',
      tags: ['Marca'],
    });
    const { id } = created.structuredContent as { id: string };

    const search = await call('notes_search', { query: 'azul' });
    expect(search.structuredContent).toMatchObject({ total: 1, notes: [{ id, tags: ['marca'] }] });

    const got = await call('notes_get', { id });
    expect(got.structuredContent).toMatchObject({ body: 'Minimalista, azul' });

    const resource = await client.readResource({ uri: `notes://${id}` });
    expect(resource.contents[0]).toMatchObject({ mimeType: 'text/markdown' });

    expect((await call('notes_delete', { id })).isError).toBeFalsy();
    const missing = await call('notes_get', { id });
    expect(missing.isError).toBe(true);
    expect(missing.content).toEqual([{ type: 'text', text: expect.stringContaining('NOT_FOUND') as string }]);
  });

  it('rechaza argumentos inválidos sin tumbar el servidor', async () => {
    const result = await call('notes_get', { id: 'no-es-uuid' }).catch((error: unknown) => error);

    // Según la versión del SDK, la validación llega como resultado isError o como error JSON-RPC.
    if (result instanceof Error) expect(result.message).toMatch(/invalid/i);
    else expect((result as CallToolResult).isError).toBe(true);
    expect((await client.listTools()).tools.length).toBeGreaterThan(0);
  });

  it('genera una imagen, la persiste y permite analizarla por id', async () => {
    const generated = await call('muse_generate_image', {
      prompt: 'un faro al amanecer',
      aspect_ratio: '16:9',
    });
    const data = generated.structuredContent as { image_id: string; uri: string; path: string };

    expect(generator.requests[0]).toMatchObject({ aspectRatio: '16:9', detail: 'high' });
    expect(generated.content).toContainEqual(
      expect.objectContaining({ type: 'resource_link', uri: data.uri }),
    );
    expect(data.path.startsWith(dataDir)).toBe(true);

    const described = await call('muse_describe_image', { image_id: data.image_id, question: '¿Qué hay?' });
    expect(described.structuredContent).toEqual({ description: 'descripción (bytes): ¿Qué hay?' });
    expect(analyzer.inputs[0]).toMatchObject({ kind: 'bytes', mimeType: 'image/jpeg' });
  });

  it('muse_describe_image exige exactamente una fuente', async () => {
    const result = await call('muse_describe_image', {});
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('exactamente uno');
  });

  it('sin MODEL_API_KEY las tools de Muse explican qué falta', async () => {
    const config = loadServerConfig({ DATA_DIR: dataDir, NOTES_STORAGE: 'memory' });
    const server = createMcpServer(buildUseCases(config), silentLogger());
    const [a, b] = InMemoryTransport.createLinkedPair();
    const bare = new Client({ name: 'bare', version: '1.0.0' });
    await Promise.all([server.connect(b), bare.connect(a)]);

    const result = (await bare.callTool({
      name: 'muse_ask',
      arguments: { question: 'hola' },
    })) as CallToolResult;

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain('MODEL_API_KEY');
    await bare.close();
  });
});
