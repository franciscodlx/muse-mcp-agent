import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Logger } from '@muse-agent/shared';
import { z } from 'zod';

import type { UseCases } from '../../../application/index.js';
import { ValidationError } from '../../../domain/shared/errors.js';
import { safely, success } from '../tool-response.js';

export const IMAGE_URI_PREFIX = 'image://';

export function registerMuseTools(server: McpServer, useCases: UseCases['creative'], logger: Logger): void {
  server.registerTool(
    'muse_ask',
    {
      title: 'Consultar a Muse',
      description:
        'Envía una pregunta a Meta Muse Spark (otro modelo de lenguaje) y devuelve su respuesta. ' +
        'Útil para una segunda opinión, contrastar un razonamiento o generar alternativas creativas. ' +
        'No tiene acceso a esta conversación: incluye en `context` todo lo que necesite saber.',
      inputSchema: {
        question: z.string().min(1).max(8_000).describe('La pregunta o tarea para Muse.'),
        context: z.string().max(30_000).optional().describe('Contexto necesario para responder.'),
        effort: z
          .enum(['low', 'medium', 'high'])
          .default('low')
          .describe('Profundidad de razonamiento: low (rápido) · high (más lento y caro).'),
      },
      outputSchema: { answer: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    safely('muse_ask', logger, async ({ question, context, effort }, extra) => {
      const answer = await useCases.ask.execute({
        question,
        effort,
        signal: extra.signal,
        ...(context && { context }),
      });
      return success({ answer });
    }),
  );

  server.registerTool(
    'muse_generate_image',
    {
      title: 'Generar imagen con Muse',
      description:
        'Genera una imagen nueva con Meta Muse Image a partir de una descripción y la guarda en disco. ' +
        'Devuelve el id (para muse_describe_image), la ruta local y el prompt que Muse reinterpretó. ' +
        'Cada llamada tiene coste (≈0,01 USD) y tarda varios segundos.',
      inputSchema: {
        prompt: z
          .string()
          .min(3)
          .max(4_000)
          .describe('Descripción detallada: sujeto, estilo, composición, luz, paleta, texto a incluir.'),
        aspect_ratio: z
          .enum(['1:1', '3:2', '2:3', '16:9', '9:16'])
          .default('1:1')
          .describe('Relación de aspecto.'),
        detail: z
          .enum(['low', 'high'])
          .default('high')
          .describe('high = Muse planifica la composición (mejor calidad); low = una pasada (más rápido).'),
      },
      outputSchema: {
        image_id: z.string(),
        uri: z.string(),
        path: z.string(),
        mime_type: z.string(),
        size_bytes: z.number().int(),
        revised_prompt: z.string().nullable(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    safely('muse_generate_image', logger, async ({ prompt, aspect_ratio, detail }, extra) => {
      const { image, revisedPrompt } = await useCases.generateImage.execute({
        prompt,
        aspectRatio: aspect_ratio,
        detail,
        signal: extra.signal,
      });
      const uri = `${IMAGE_URI_PREFIX}${image.id}`;
      return success(
        {
          image_id: image.id,
          uri,
          path: image.location,
          mime_type: image.mimeType,
          size_bytes: image.sizeBytes,
          revised_prompt: revisedPrompt,
        },
        [{ type: 'resource_link', uri, name: image.id, mimeType: image.mimeType }],
      );
    }),
  );

  server.registerTool(
    'muse_describe_image',
    {
      title: 'Analizar imagen con Muse',
      description:
        'Analiza una imagen con la visión de Meta Muse Spark y responde a una pregunta sobre ella. ' +
        'Acepta el id de una imagen generada con muse_generate_image o una URL https pública ' +
        '(exactamente uno de los dos). Útil para verificar que una imagen generada cumple el brief.',
      inputSchema: {
        image_id: z.string().optional().describe('Id devuelto por muse_generate_image.'),
        url: z.url().optional().describe('URL https de una imagen pública.'),
        question: z
          .string()
          .min(1)
          .max(4_000)
          .default('Describe la imagen con detalle: sujeto, composición, estilo, colores y texto visible.')
          .describe('Qué quieres saber de la imagen.'),
      },
      outputSchema: { description: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    safely('muse_describe_image', logger, async ({ image_id, url, question }, extra) => {
      if (Boolean(image_id) === Boolean(url)) {
        throw new ValidationError('Indica exactamente uno: image_id o url.');
      }
      const source = image_id ? { imageId: image_id } : { url: url ?? '' };
      const description = await useCases.describeImage.execute({ ...source, question, signal: extra.signal });
      return success({ description });
    }),
  );
}
