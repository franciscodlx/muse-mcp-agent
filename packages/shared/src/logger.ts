import { pino, type Logger } from 'pino';

import type { LogLevel } from './env.js';

export type { Logger } from 'pino';

/**
 * Logger estructurado (JSON) que escribe SIEMPRE en stderr.
 *
 * Es obligatorio en un servidor MCP por stdio: stdout transporta el protocolo
 * JSON-RPC y cualquier byte extra lo corrompe. En la CLI del agente evita que
 * los logs se mezclen con la respuesta del modelo.
 */
export function createLogger(name: string, level: LogLevel = 'info'): Logger {
  return pino(
    {
      name,
      level,
      base: { name },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: ['apiKey', '*.apiKey', 'authorization', '*.authorization', 'headers.authorization'],
        censor: '[redacted]',
      },
    },
    pino.destination({ fd: 2, sync: false }),
  );
}

/** Logger que descarta todo; útil en tests. */
export function silentLogger(): Logger {
  return pino({ level: 'silent' });
}
