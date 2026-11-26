import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import type { UseCases } from '../../../application/index.js';
import type { Note } from '../../../domain/notes/note.js';

function single(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

function toMarkdown(note: Note): string {
  const tags = note.tags.length ? `\n\nEtiquetas: ${note.tags.map((tag) => `#${tag}`).join(' ')}` : '';
  return `# ${note.title}\n\n${note.body}${tags}\n`;
}

/**
 * Resources: datos que el HOST (no el modelo) puede listar y adjuntar como contexto.
 * Exponemos las mismas notas e imágenes que manejan las tools.
 */
export function registerResources(server: McpServer, useCases: UseCases): void {
  server.registerResource(
    'note',
    new ResourceTemplate('notes://{id}', {
      list: async () => ({
        resources: (await useCases.notes.list.execute()).map((note) => ({
          uri: `notes://${note.id}`,
          name: note.title,
          mimeType: 'text/markdown',
        })),
      }),
    }),
    { title: 'Nota', description: 'Nota guardada por el agente, en Markdown.', mimeType: 'text/markdown' },
    async (uri, { id }) => {
      const note = await useCases.notes.get.execute(single(id));
      return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: toMarkdown(note) }] };
    },
  );

  server.registerResource(
    'image',
    new ResourceTemplate('image://{id}', {
      list: async () => ({
        resources: (await useCases.creative.listImages.execute()).map((image) => ({
          uri: `image://${image.id}`,
          name: image.id,
          mimeType: image.mimeType,
        })),
      }),
    }),
    { title: 'Imagen generada', description: 'Imagen generada con Muse Image.' },
    async (uri, { id }) => {
      const image = await useCases.creative.loadImage.execute(single(id));
      return {
        contents: [
          { uri: uri.href, mimeType: image.mimeType, blob: Buffer.from(image.bytes).toString('base64') },
        ],
      };
    },
  );
}
