# CLAUDE.md

Agente IA (Claude API) + servidor MCP propio con capacidades de Meta Muse. Monorepo pnpm, TypeScript estricto. Docs y mensajes en **español**; identificadores en **inglés**.

## Comandos

- `pnpm check` — typecheck + lint + format + tests. Ejecútalo antes de dar algo por terminado.
- `pnpm test` / `pnpm vitest run <ruta>` — tests.
- `pnpm agent` — REPL (necesita `ANTHROPIC_API_KEY` en `.env`). `pnpm server:stdio|server:http` — servidor MCP desde `src/`.
- `pnpm build` — `tsc -b` a `dist/` (lo necesita `.mcp.json` y `start:*`).

## Reglas de arquitectura

- Capas por paquete: `domain → application → infrastructure/presentation → main`. ESLint (`no-restricted-imports`) rompe el lint si `domain` importa otra capa o `application` importa infraestructura/presentación.
- Las implementaciones concretas solo se instancian en `main/` (composition root). Nada de singletons ni `new` de adaptadores en casos de uso.
- El servidor MCP por stdio **no puede escribir en stdout**: usa el logger de `@muse-agent/shared` (stderr). `console.*` está prohibido fuera de `main/` y de la CLI.
- Errores de negocio: subclases de `DomainError`; la presentación MCP los convierte en `isError` con `[CODE] mensaje + pista`. No lances `Error` genérico desde el dominio.
- Tipos del SDK de Anthropic: úsalos (alias en `agent/src/application/model-gateway.ts`), no redefinas `MessageParam` & co.

## Añadir una tool MCP

1. Puerto(s) en `mcp-server/src/domain/` si hay dependencia nueva; caso de uso en `application/`.
2. Adaptador en `infrastructure/` e inyección en `main/container.ts` (y en `UseCases`).
3. `registerTool` en `presentation/mcp/tools/`: `title`, descripción que diga qué devuelve y qué NO hace, `inputSchema` estricto con `.describe()`, `outputSchema`, anotaciones `readOnlyHint`/`destructiveHint`/`openWorldHint`, handler envuelto en `safely()`.
4. Test de integración en `test/integration/mcp-server.test.ts` (cliente MCP real + fakes de puertos) y actualiza la lista esperada de tools.

## Claude API (agente)

- Modelo por defecto `claude-opus-5-5`: thinking siempre adaptativo (no envíes `disabled` ni `budget_tokens`: 400), `tool_choice` forzado da 400, effort por defecto de la API es `medium` (aquí se fija `high`).
- Historial **append-only** y cada `tool_use` con su `tool_result`: no reescribas mensajes anteriores (rompe caché y preserved thinking).
- Fallbacks (`server-side-fallback-2026-07-01`): ver `echoableContent()` para cómo se reenvía un turno con bloque `fallback`.

## Secretos

`.env` está en `.gitignore`. No pegues valores de `ANTHROPIC_API_KEY`, `MODEL_API_KEY` ni `MCP_HTTP_TOKEN` en el chat ni en commits.
