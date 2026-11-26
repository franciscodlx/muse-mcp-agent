# ADR 0002 — Bucle agéntico propio (Messages API) con MCP del lado del cliente

- **Estado**: aceptada · 2026-11-26

## Contexto

Queremos un agente que use herramientas propias expuestas por MCP. Hay cuatro formas de construirlo sobre Claude:

| Opción                                      | Quién ejecuta el bucle            | Cómo llegan las tools MCP              |
| ------------------------------------------- | --------------------------------- | -------------------------------------- |
| Managed Agents (beta)                       | Anthropic, con sandbox por sesión | Servidor MCP accesible por URL pública |
| Messages API + conector MCP (`mcp_servers`) | Anthropic (server-side)           | Servidor MCP accesible por URL pública |
| Messages API + Tool Runner (beta del SDK)   | El SDK, en nuestro proceso        | Las adaptamos nosotros                 |
| Messages API + bucle propio                 | Nosotros                          | Cliente MCP en nuestro proceso         |

## Decisión

**Bucle propio sobre la Messages API, con el agente actuando como cliente MCP.**

- El servidor MCP corre en local (stdio) sin exponerse a Internet; las opciones server-side exigen una URL pública.
- Controlamos explícitamente aprobación humana, tool calls paralelas, invariantes del historial, cancelación y el eco de turnos tras un fallback de servidor: el objetivo del proyecto es enseñar esas piezas, no ocultarlas.
- Evitamos depender de la beta del Tool Runner en el núcleo.

## Consecuencias

- ✅ Funciona offline respecto a la red pública: solo salen las llamadas a la Claude API y a Muse.
- ✅ El mismo servidor MCP sirve a Claude Code / Claude Desktop sin cambios.
- ➖ Mantenemos nosotros el bucle (≈150 líneas con tests).
- 🔁 Si el agente tiene que funcionar sin un proceso nuestro encendido (programado, multiusuario, de larga duración), migrar a **Managed Agents** desplegando `mcp-server` en modo HTTP (`Dockerfile`) y registrándolo como servidor MCP del agente.
