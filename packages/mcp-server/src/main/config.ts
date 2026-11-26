import { logLevel, parseEnv } from '@muse-agent/shared';
import { z } from 'zod';

const ServerEnv = z.object({
  // Meta Model API (Muse). Opcional: sin clave, las tools muse_* responden con un error explicativo.
  MODEL_API_KEY: z.string().min(1).optional(),
  MUSE_BASE_URL: z.url().default('https://api.meta.ai/v1'),
  MUSE_CHAT_MODEL: z.string().default('muse-spark-1.3'),
  MUSE_IMAGE_MODEL: z.string().default('muse-image-1.0'),
  MUSE_IMAGE_FORMAT: z.enum(['jpeg', 'png', 'webp']).default('jpeg'),
  MUSE_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  MUSE_END_USER_ID: z.string().min(1).default('local-user'),

  DATA_DIR: z.string().default('./data'),
  NOTES_STORAGE: z.enum(['file', 'memory']).default('file'),
  LOG_LEVEL: logLevel.default('info'),

  // Solo transporte HTTP
  MCP_HTTP_HOST: z.string().default('127.0.0.1'),
  MCP_HTTP_PORT: z.coerce.number().int().min(1).max(65_535).default(3333),
  /** Si se define, se exige `Authorization: Bearer <token>`. */
  MCP_HTTP_TOKEN: z.string().min(16).optional(),
  /** Orígenes permitidos (coma-separados). Las peticiones sin Origin (CLI, server-to-server) se aceptan. */
  MCP_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost,http://127.0.0.1')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
});

export type ServerConfig = z.infer<typeof ServerEnv>;

export function loadServerConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  return parseEnv(ServerEnv, env);
}
