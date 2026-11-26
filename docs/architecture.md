# Arquitectura

## Visión general

```mermaid
flowchart LR
  user([Usuario]) -- CLI --> agent

  subgraph agent["@muse-agent/agent (cliente MCP)"]
    repl[presentation/cli] --> loop[application/Agent<br/>bucle agéntico]
    loop --> mg[[ModelGateway]]
    loop --> tg[[ToolGateway]]
    loop --> ap[[ApprovalPolicy]]
    mg -.implementa.- anth[infrastructure/anthropic]
    tg -.implementa.- mcpc[infrastructure/mcp]
  end

  anth -- "Messages API (stream)" --> claude[(Claude API<br/>claude-opus-5-5)]
  mcpc -- "MCP: stdio o Streamable HTTP" --> server

  subgraph server["@muse-agent/mcp-server (servidor MCP 'muse-studio')"]
    tools[presentation/mcp<br/>tools · resources · prompts] --> uc[application<br/>casos de uso]
    uc --> ports[[domain: puertos]]
    ports -.implementa.- repo[infrastructure/persistence]
    ports -.implementa.- store[infrastructure/storage]
    ports -.implementa.- museA[infrastructure/muse]
  end

  museA --> muse[(Meta Model API<br/>Muse Spark · Muse Image)]
  repo --> disk[(data/notes.json)]
  store --> img[(data/images/)]
```

## Paquetes

| Paquete       | Responsabilidad                                                               | Depende de              |
| ------------- | ----------------------------------------------------------------------------- | ----------------------- |
| `shared`      | Logger (stderr), config tipada con Zod, `AppError`                            | —                       |
| `muse-client` | Cliente HTTP de la Meta Model API: chat, visión, imagen. Reintentos + timeout | —                       |
| `mcp-server`  | Servidor MCP con tools propias (notas + Muse), resources y prompts            | `shared`, `muse-client` |
| `agent`       | CLI: bucle agéntico sobre la Claude API que consume tools vía MCP             | `shared`                |

El agente **no** depende del servidor: solo habla MCP. Podría conectarse a cualquier otro servidor MCP, y el servidor puede usarse desde Claude Code, Claude Desktop o el MCP Inspector.

## Capas (Clean Architecture)

```
main ──► presentation ──► application ──► domain
  └────► infrastructure ──────┘─────────────┘
```

- **domain**: entidades, reglas e interfaces (puertos). Sin dependencias de frameworks ni de I/O.
- **application**: casos de uso que orquestan puertos. No conoce MCP, Express ni Muse.
- **infrastructure**: adaptadores que implementan los puertos (Muse, disco, SDK de MCP, SDK de Anthropic).
- **presentation**: la interfaz con el mundo (tools MCP, CLI).
- **main**: composition root. El único sitio que hace `new` de implementaciones concretas.

Las fronteras se comprueban en ESLint (`no-restricted-imports` por carpeta): importar `infrastructure` desde `domain` falla el lint.

## El bucle agéntico (`packages/agent/src/application/agent.ts`)

1. Añade el mensaje del usuario al historial (append-only).
2. Llama al modelo con `system` + historial + tools (ordenadas por nombre → caché estable).
3. Según `stop_reason`:
   - `tool_use` → revisa aprobación, ejecuta las tools **en paralelo** vía MCP y devuelve **todos** los `tool_result` en un solo mensaje. Vuelve a 2.
   - `pause_turn` → reenvía para que el servidor continúe.
   - `end_turn` → fin del turno.
   - `max_tokens` / `refusal` / `model_context_window_exceeded` → fin, sin ejecutar tool calls truncadas.
4. Invariante: toda `tool_use` del historial recibe su `tool_result` (denegada, fallida, cancelada o truncada incluidas), para que la siguiente petición sea válida.
5. Tope de iteraciones (`AGENT_MAX_ITERATIONS`) contra bucles infinitos.

## Decisiones de la Claude API

| Aspecto    | Decisión                                                               | Por qué                                                                         |
| ---------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Modelo     | `claude-opus-5-5`                                                      | Modelo Opus actual; configurable con `CLAUDE_MODEL`                             |
| Thinking   | `adaptive` (siempre activo en Opus 5.5) + `display: summarized`        | El modelo decide cuánto pensar; el resumen se muestra atenuado en la CLI        |
| Effort     | `high` por defecto                                                     | Opus 5.5 usa `medium` si no se indica; para trabajo agéntico conviene fijarlo   |
| Streaming  | Siempre                                                                | `max_tokens` alto sin timeouts HTTP y salida en vivo                            |
| Caching    | Breakpoint en `system` + caché automática del historial                | Prefijo estable: sin timestamps volátiles en el system prompt                   |
| Fallbacks  | `fallbacks: "default"` (beta)                                          | Un falso positivo de los clasificadores no deja al usuario sin respuesta        |
| Tool input | `eager_input_streaming: true`                                          | Los argumentos llegan según se generan; el servidor MCP valida contra su schema |
| Reintentos | SDK (`maxRetries`) para 429/5xx; el gateway reintenta cortes de stream | No reimplementar lo que ya hace el SDK                                          |

## Diseño de las tools MCP

- Una tool por acción (7 en total): bien por debajo del umbral en que conviene el patrón _search + execute_.
- Lectura y escritura separadas; todas con `readOnlyHint` / `destructiveHint` / `openWorldHint` y `title`.
- `inputSchema` estricto (Zod) y `outputSchema` + `structuredContent` (con texto JSON de respaldo).
- Errores como resultados `isError` con un código y una pista accionable (`[NOT_FOUND] … Usa notes_search…`). Los errores inesperados se registran completos pero se devuelven genéricos.
- Las imágenes se guardan en disco y se devuelve un `resource_link`: el modelo recibe un id, no megabytes de base64.
