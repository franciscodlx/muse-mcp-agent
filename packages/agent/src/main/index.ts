#!/usr/bin/env node
/**
 * Composition root del agente.
 *
 *   pnpm agent                 → REPL interactivo
 *   pnpm agent "haz X"         → un solo turno y sale
 */
import { createInterface } from 'node:readline/promises';
import { styleText } from 'node:util';

import Anthropic from '@anthropic-ai/sdk';
import { createLogger, errorMessage, loadDotEnv } from '@muse-agent/shared';

import { Agent } from '../application/agent.js';
import { buildSystemPrompt } from '../application/system-prompt.js';
import { RiskBasedApproval } from '../domain/approval.js';
import { AnthropicModelGateway } from '../infrastructure/anthropic/anthropic-model-gateway.js';
import { McpToolGateway, type McpConnection } from '../infrastructure/mcp/mcp-tool-gateway.js';
import { CliConfirmer } from '../presentation/cli/cli-confirmer.js';
import { Repl } from '../presentation/cli/repl.js';
import { TerminalRenderer } from '../presentation/cli/terminal-renderer.js';
import { loadAgentConfig, type AgentConfig } from './config.js';

function mcpConnection(config: AgentConfig): McpConnection {
  if (config.MCP_TRANSPORT === 'http') {
    return {
      kind: 'http',
      url: config.MCP_SERVER_URL,
      ...(config.MCP_HTTP_TOKEN && { token: config.MCP_HTTP_TOKEN }),
    };
  }
  return {
    kind: 'stdio',
    command: config.MCP_SERVER_COMMAND,
    args: config.MCP_SERVER_ARGS,
    cwd: process.cwd(),
  };
}

async function main(): Promise<number> {
  loadDotEnv();
  const config = loadAgentConfig();
  const logger = createLogger('agent', config.LOG_LEVEL);

  const tools = await McpToolGateway.connect(mcpConnection(config), logger);
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });

  try {
    const renderer = new TerminalRenderer(process.stdout, config.AGENT_VERBOSE);
    const agent = await Agent.create({
      model: new AnthropicModelGateway({
        client: new Anthropic({ maxRetries: config.CLAUDE_MAX_RETRIES }),
        model: config.CLAUDE_MODEL,
        maxTokens: config.CLAUDE_MAX_TOKENS,
        effort: config.CLAUDE_EFFORT,
        fallbacks: config.CLAUDE_FALLBACKS,
        showThinking: config.CLAUDE_SHOW_THINKING,
        logger,
      }),
      tools,
      approval: new RiskBasedApproval(config.AGENT_APPROVAL, new CliConfirmer(rl)),
      systemPrompt: buildSystemPrompt({
        today: new Date().toISOString().slice(0, 10),
        ...(tools.instructions() && { serverInstructions: tools.instructions() }),
      }),
      maxIterations: config.AGENT_MAX_ITERATIONS,
      observer: renderer,
    });

    const banner = `${styleText('bold', 'Muse Studio Agent')} ${styleText(
      'dim',
      `· ${config.CLAUDE_MODEL} (effort ${config.CLAUDE_EFFORT}) · MCP ${tools.serverName()} · ${agent.tools.length} tools · aprobación: ${config.AGENT_APPROVAL}`,
    )}`;
    const repl = new Repl(agent, rl, renderer, banner);

    const oneShot = process.argv.slice(2).join(' ').trim();
    if (oneShot) return (await repl.turn(oneShot))?.status === 'completed' ? 0 : 1;

    await repl.start();
    return 0;
  } finally {
    rl.close();
    await tools.close();
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(styleText('red', `[agent] ${errorMessage(error)}`));
    process.exit(1);
  },
);
