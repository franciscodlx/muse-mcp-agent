import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { Logger } from '@muse-agent/shared';

import { DomainError, UpstreamError } from '../../domain/shared/errors.js';

/**
 * Respuesta de éxito: texto JSON (compatibilidad con todos los hosts) +
 * `structuredContent` validable contra el `outputSchema` de la tool.
 */
export function success(
  data: Record<string, unknown>,
  extra: CallToolResult['content'] = [],
): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }, ...extra],
    structuredContent: data,
  };
}

/**
 * Convierte cualquier error en un resultado `isError` que el modelo puede leer y
 * del que puede recuperarse. Nunca deja que una excepción tumbe el transporte.
 * Los errores inesperados se registran completos pero se devuelven genéricos
 * (no filtramos stack traces ni detalles internos al modelo).
 */
export function failure(error: unknown, logger: Logger, tool: string): CallToolResult {
  if (error instanceof DomainError) {
    const retry =
      error instanceof UpstreamError && error.retryable ? ' (transitorio: puedes reintentar)' : '';
    logger.info({ tool, code: error.code, reason: error.message }, 'tool rechazada (error de negocio)');
    return { isError: true, content: [{ type: 'text', text: `[${error.code}] ${error.message}${retry}` }] };
  }
  logger.error({ tool, err: error }, 'error inesperado en tool');
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: '[INTERNAL_ERROR] Error interno del servidor. Revisa los logs del servidor MCP.',
      },
    ],
  };
}

/** Envuelve un handler para que todo error acabe en `failure()`. */
export function safely<TArgs, TExtra>(
  tool: string,
  logger: Logger,
  handler: (args: TArgs, extra: TExtra) => Promise<CallToolResult>,
): (args: TArgs, extra: TExtra) => Promise<CallToolResult> {
  return async (args, extra) => {
    const startedAt = performance.now();
    try {
      const result = await handler(args, extra);
      logger.debug({ tool, ms: Math.round(performance.now() - startedAt) }, 'tool ok');
      return result;
    } catch (error) {
      return failure(error, logger, tool);
    }
  };
}
