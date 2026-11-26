import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Logger } from '@muse-agent/shared';
import { z } from 'zod';

import type { UseCases } from '../../../application/index.js';
import { NOTE_LIMITS, type Note } from '../../../domain/notes/note.js';
import { safely, success } from '../tool-response.js';

const noteId = z.uuid().describe('Id de la nota (lo devuelven notes_create y notes_search).');

const noteSummary = {
  id: z.string(),
  title: z.string(),
  tags: z.array(z.string()),
  updatedAt: z.string(),
};

function toSummary(note: Note) {
  return { id: note.id, title: note.title, tags: [...note.tags], updatedAt: note.updatedAt.toISOString() };
}

const SNIPPET_LENGTH = 160;

export function registerNoteTools(server: McpServer, useCases: UseCases['notes'], logger: Logger): void {
  server.registerTool(
    'notes_create',
    {
      title: 'Crear nota',
      description:
        'Guarda una nota persistente (memoria a largo plazo del agente): decisiones, hallazgos, ' +
        'prompts que funcionaron, preferencias del usuario. Devuelve el id de la nota creada. ' +
        'No modifica notas existentes.',
      inputSchema: {
        title: z.string().min(1).max(NOTE_LIMITS.titleMax).describe('Título corto y buscable.'),
        body: z.string().max(NOTE_LIMITS.bodyMax).describe('Contenido en Markdown.'),
        tags: z
          .array(z.string().min(1).max(NOTE_LIMITS.tagMax))
          .max(NOTE_LIMITS.tagsMax)
          .optional()
          .describe('Etiquetas en minúsculas para filtrar después (p. ej. "prompt", "cliente-x").'),
      },
      outputSchema: noteSummary,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    safely('notes_create', logger, async ({ title, body, tags }) => {
      const note = await useCases.create.execute({ title, body, ...(tags && { tags }) });
      return success(toSummary(note));
    }),
  );

  server.registerTool(
    'notes_search',
    {
      title: 'Buscar notas',
      description:
        'Busca notas por palabras clave (título, cuerpo y etiquetas) y/o por etiqueta exacta. ' +
        'Devuelve resúmenes ordenados por relevancia con un extracto; usa notes_get para el contenido completo. ' +
        'Sin query ni tag devuelve las más recientes.',
      inputSchema: {
        query: z.string().max(200).optional().describe('Palabras clave separadas por espacios.'),
        tag: z.string().max(NOTE_LIMITS.tagMax).optional().describe('Filtra por esta etiqueta exacta.'),
        limit: z.number().int().min(1).max(50).default(10).describe('Máximo de resultados (tope 50).'),
      },
      outputSchema: {
        total: z.number().int().describe('Coincidencias totales antes de aplicar limit.'),
        notes: z.array(z.object({ ...noteSummary, snippet: z.string() })),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safely('notes_search', logger, async ({ query, tag, limit }) => {
      const { total, notes } = await useCases.search.execute({
        limit,
        ...(query && { query }),
        ...(tag && { tag }),
      });
      return success({
        total,
        notes: notes.map((note) => ({ ...toSummary(note), snippet: note.body.slice(0, SNIPPET_LENGTH) })),
      });
    }),
  );

  server.registerTool(
    'notes_get',
    {
      title: 'Leer nota',
      description:
        'Devuelve el contenido completo de una nota por su id. Si no tienes el id, usa notes_search.',
      inputSchema: { id: noteId },
      outputSchema: { ...noteSummary, body: z.string(), createdAt: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safely('notes_get', logger, async ({ id }) => {
      const note = await useCases.get.execute(id);
      return success({ ...toSummary(note), body: note.body, createdAt: note.createdAt.toISOString() });
    }),
  );

  server.registerTool(
    'notes_delete',
    {
      title: 'Borrar nota',
      description: 'Borra una nota de forma permanente. No se puede deshacer.',
      inputSchema: { id: noteId },
      outputSchema: { deleted: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    safely('notes_delete', logger, async ({ id }) => {
      await useCases.delete.execute(id);
      return success({ deleted: id });
    }),
  );
}
