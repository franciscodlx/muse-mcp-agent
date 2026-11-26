import { describe, expect, it } from 'vitest';

import { forwardedEnv } from '../../src/infrastructure/mcp/mcp-tool-gateway.js';

describe('forwardedEnv', () => {
  it('reenvía al servidor MCP solo lo que necesita (nunca la clave de Anthropic)', () => {
    const env = forwardedEnv({
      MODEL_API_KEY: 'muse',
      MUSE_CHAT_MODEL: 'muse-spark-1.3',
      DATA_DIR: './data',
      ANTHROPIC_API_KEY: 'secreto',
      MCP_HTTP_TOKEN: 'otro-secreto',
    });

    expect(env).toMatchObject({
      MODEL_API_KEY: 'muse',
      MUSE_CHAT_MODEL: 'muse-spark-1.3',
      DATA_DIR: './data',
    });
    expect(env).not.toHaveProperty('ANTHROPIC_API_KEY');
    expect(env).not.toHaveProperty('MCP_HTTP_TOKEN');
  });
});
