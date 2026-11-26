import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ConfigError, envBoolean, parseEnv } from '../src/index.js';

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  API_KEY: z.string().min(1),
  DEBUG: envBoolean.default(false),
});

describe('parseEnv', () => {
  it('devuelve la configuración tipada aplicando defaults y coerción', () => {
    const config = parseEnv(schema, { API_KEY: 'secret', DEBUG: '1' });

    expect(config).toEqual({ PORT: 3000, API_KEY: 'secret', DEBUG: true });
  });

  it('lanza ConfigError listando todas las variables inválidas', () => {
    expect(() => parseEnv(schema, { PORT: '-1' })).toThrow(ConfigError);
    expect(() => parseEnv(schema, { PORT: '-1' })).toThrow(/PORT[\s\S]*API_KEY/);
  });
});
