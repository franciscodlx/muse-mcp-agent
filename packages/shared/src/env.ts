import { z } from 'zod';

import { ConfigError } from './errors.js';

/**
 * Carga `.env` del directorio actual con el loader nativo de Node (sin dotenv).
 * Las variables ya definidas en el proceso tienen prioridad.
 */
export function loadDotEnv(path = '.env'): void {
  try {
    process.loadEnvFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

/**
 * Valida un objeto de entorno contra un schema de Zod y devuelve la config tipada.
 * Falla rápido (al arrancar) con un mensaje que lista todas las variables inválidas.
 *
 * Una variable vacía (`FOO=` en `.env`) se trata como no definida, para que se
 * apliquen los defaults y los campos opcionales no fallen su validación.
 */
export function parseEnv<TSchema extends z.ZodType>(
  schema: TSchema,
  env: Record<string, string | undefined> = process.env,
): z.infer<TSchema> {
  const defined = Object.fromEntries(Object.entries(env).filter(([, value]) => value?.trim()));
  const result = schema.safeParse(defined);
  if (result.success) return result.data;

  const issues = result.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(raíz)'}: ${issue.message}`)
    .join('\n');
  throw new ConfigError(`Configuración inválida:\n${issues}`);
}

/** Helpers reutilizables para schemas de entorno. */
export const envBoolean = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

export const logLevel = z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);
export type LogLevel = z.infer<typeof logLevel>;
