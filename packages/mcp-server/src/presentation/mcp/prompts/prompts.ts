import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

/** Prompts: flujos predefinidos que el USUARIO invoca (p. ej. como slash command en Claude Code). */
export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'creative_brief',
    {
      title: 'Brief creativo con imagen',
      description:
        'Pide un concepto visual, genera la imagen con Muse, la verifica y guarda el resultado como nota.',
      argsSchema: {
        topic: z.string().describe('De qué trata la pieza.'),
        audience: z.string().optional().describe('Para quién es.'),
      },
    },
    ({ topic, audience }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Quiero una pieza visual sobre: ${topic}.`,
              audience ? `Público: ${audience}.` : '',
              '1. Busca en mis notas si ya hay decisiones de estilo relacionadas.',
              '2. Propón un concepto y un prompt de imagen detallado.',
              '3. Genera la imagen con Muse y verifica con muse_describe_image que cumple el concepto.',
              '4. Si no lo cumple, ajusta el prompt y repite (máximo 2 intentos más).',
              '5. Guarda una nota con el concepto, el prompt final y el id de la imagen.',
            ]
              .filter(Boolean)
              .join('\n'),
          },
        },
      ],
    }),
  );
}
