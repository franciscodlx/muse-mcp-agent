# Muse MCP Agent

Agente de IA en **TypeScript** que usa la **Claude API** y consume **herramientas propias expuestas vía Model Context Protocol (MCP)**. El servidor MCP incluido (`muse-studio`) ofrece memoria persistente (notas) y las capacidades de **Meta Muse**: segunda opinión con Muse Spark, visión y generación de imágenes con Muse Image.

```
› Genera una portada 16:9 para un post sobre café de especialidad y guarda el prompt en mis notas
💭 Buscaré primero si hay decisiones de estilo guardadas…
⚙ notes_search {"query":"estilo portada"}
  ✓ notes_search · 4 ms · {"total": 1, …}
? ¿Ejecutar muse_generate_image (con efectos)? [s/N] s
⚙ muse_generate_image {"prompt":"…","aspect_ratio":"16:9"}
  ✓ muse_generate_image · 8412 ms · {"image_id": "…", "path": "…/data/images/….jpg"}
⚙ muse_describe_image {"image_id":"…","question":"¿Cumple el concepto?"}
⚙ notes_create {"title":"Portada café de especialidad",…}
Listo: la imagen está en data/images/….jpg y el prompt quedó guardado.
```

## Qué incluye

|                                           |                                                                                                                                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Agente** (`packages/agent`)             | Bucle agéntico propio sobre la Messages API: streaming, adaptive thinking, `effort`, prompt caching, fallbacks de servidor, tool calls paralelas, aprobación humana por nivel de riesgo, cancelación con Ctrl+C |
| **Servidor MCP** (`packages/mcp-server`)  | 7 tools anotadas con schemas de entrada y salida, resources (`notes://`, `image://`), un prompt (`creative_brief`), transportes **stdio** y **Streamable HTTP** (token Bearer + validación de Origin)           |
| **Cliente Muse** (`packages/muse-client`) | Meta Model API con `fetch` nativo, timeout, reintentos con backoff y errores tipados                                                                                                                            |
| **Calidad**                               | TypeScript estricto, ESLint type-checked con fronteras de arquitectura, Prettier, 44 tests con Vitest (unitarios + integración MCP real en memoria y por HTTP)                                                  |

### Tools del servidor `muse-studio`

| Tool                  | Tipo                | Qué hace                                                        |
| --------------------- | ------------------- | --------------------------------------------------------------- |
| `notes_create`        | escritura           | Guarda una nota (memoria entre sesiones)                        |
| `notes_search`        | lectura             | Busca por palabras clave y/o etiqueta, ordenadas por relevancia |
| `notes_get`           | lectura             | Contenido completo de una nota                                  |
| `notes_delete`        | destructiva         | Borra una nota                                                  |
| `muse_ask`            | lectura · externa   | Pregunta a Muse Spark (segunda opinión)                         |
| `muse_generate_image` | escritura · externa | Genera una imagen con Muse Image y la guarda en `data/images/`  |
| `muse_describe_image` | lectura · externa   | Analiza una imagen (por id o URL https) con la visión de Muse   |

## Requisitos

- Node.js ≥ 22.12 y pnpm ≥ 10
- Credencial de Anthropic: `ANTHROPIC_API_KEY` (o `ant auth login`)
- Opcional: `MODEL_API_KEY` de la Meta Model API para las tools `muse_*`

## Puesta en marcha

```bash
pnpm install
cp .env.example .env      # rellena ANTHROPIC_API_KEY y, si la tienes, MODEL_API_KEY
pnpm agent                # REPL interactivo (lanza el servidor MCP por stdio)
pnpm agent "¿qué notas tengo sobre la marca?"   # un solo turno
```

Comandos del REPL: `/tools`, `/reset`, `/help`, `/exit`. **Ctrl+C** cancela la respuesta en curso.

### Servidor MCP por HTTP

```bash
pnpm server:http                         # http://127.0.0.1:3333/mcp  ·  /healthz
MCP_TRANSPORT=http pnpm agent            # el agente se conecta por URL
docker build -t muse-studio-mcp . && docker run -p 3333:3333 -e MODEL_API_KEY -e MCP_HTTP_TOKEN muse-studio-mcp
```

### Usar el servidor desde otros hosts MCP

```bash
pnpm build
claude mcp add muse-studio -- node "$PWD/packages/mcp-server/dist/main/stdio.js"   # Claude Code
pnpm inspector                                                                    # MCP Inspector
```

El repo incluye `.mcp.json`, así que Claude Code abierto en esta carpeta ya ofrece el servidor (tras `pnpm build`).

## Scripts

| Script                                                  |                                                        |
| ------------------------------------------------------- | ------------------------------------------------------ |
| `pnpm agent` / `pnpm server:stdio` / `pnpm server:http` | Ejecutan desde `src/` con tsx (sin build)              |
| `pnpm build`                                            | `tsc -b` de todos los paquetes a `dist/`               |
| `pnpm start:agent` / `pnpm start:http`                  | Ejecutan el build de producción                        |
| `pnpm test` · `pnpm test:coverage`                      | Vitest                                                 |
| `pnpm lint` · `pnpm format` · `pnpm typecheck`          | Calidad                                                |
| `pnpm check`                                            | typecheck + lint + format + tests (lo que correría CI) |

## Configuración

Toda la configuración se valida al arrancar con Zod; si falta o sobra algo, el proceso falla con un mensaje que lista cada variable inválida. Ver [`.env.example`](.env.example).

| Variable           | Default           |                                                                     |
| ------------------ | ----------------- | ------------------------------------------------------------------- |
| `CLAUDE_MODEL`     | `claude-opus-5-5` |                                                                     |
| `CLAUDE_EFFORT`    | `high`            | `low`…`max`: profundidad de razonamiento y coste                    |
| `CLAUDE_FALLBACKS` | `true`            | Fallback de servidor si los clasificadores rechazan la petición     |
| `AGENT_APPROVAL`   | `writes`          | `never` · `writes` (pregunta antes de tools con efectos) · `always` |
| `MCP_TRANSPORT`    | `stdio`           | `stdio` · `http`                                                    |
| `NOTES_STORAGE`    | `file`            | `file` (`data/notes.json`) · `memory`                               |

## Arquitectura

Ver [`docs/architecture.md`](docs/architecture.md) y las decisiones en [`docs/adr/`](docs/adr/).

```
packages/
  shared/         logger (stderr), config tipada, errores base
  muse-client/    cliente de la Meta Model API
  mcp-server/src/
    domain/          entidades, reglas y puertos (sin dependencias)
    application/     casos de uso
    infrastructure/  Muse, JSON en disco, imágenes en disco
    presentation/    tools, resources y prompts MCP
    main/            composition root + transportes stdio/HTTP
  agent/src/
    domain/          tools, aprobación, eventos
    application/     bucle agéntico, mapeos, system prompt
    infrastructure/  Claude API (SDK de Anthropic), cliente MCP
    presentation/    CLI (REPL, renderer, confirmaciones)
    main/            composition root
```

## Seguridad

- El servidor MCP por stdio **nunca escribe en stdout** salvo el protocolo; los logs (pino) van a stderr con redacción de credenciales.
- El agente reenvía al proceso del servidor solo las variables que necesita: la clave de Anthropic no sale del agente.
- HTTP: escucha en `127.0.0.1` por defecto, valida `Origin` (DNS rebinding), token Bearer con comparación en tiempo constante, límite de body de 1 MB.
- Ids de imagen validados por regex antes de tocar disco (sin path traversal); `muse_describe_image` solo acepta URLs `https://`.
- Las tools con efectos requieren confirmación del usuario por defecto (`AGENT_APPROVAL=writes`).
