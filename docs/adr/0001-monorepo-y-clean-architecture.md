# ADR 0001 — Monorepo pnpm con Clean Architecture por paquete

- **Estado**: aceptada · 2026-11-26

## Contexto

El proyecto tiene dos programas que evolucionan por separado (un servidor MCP y un agente que lo consume) y un cliente de una API externa (Muse) que podría reutilizarse.

## Decisión

- Monorepo **pnpm workspaces** con 4 paquetes: `shared`, `muse-client`, `mcp-server`, `agent`.
- **TypeScript project references** (`tsc -b`) para builds incrementales y tipos entre paquetes.
- Cada paquete exporta `src/` bajo la condición `development` y `dist/` por defecto: en desarrollo `tsx` ejecuta el código fuente sin compilar; en producción se usa el build.
- Dentro de `mcp-server` y `agent`, capas `domain / application / infrastructure / presentation / main`, con la regla de dependencias comprobada por ESLint.
- Inyección de dependencias **manual** en un composition root (`main/container.ts`, `main/index.ts`): sin contenedor IoC ni decoradores.

## Consecuencias

- ✅ El dominio y los casos de uso se testean sin red ni disco (fakes de los puertos).
- ✅ Cambiar Muse por otro proveedor, o el JSON por una base de datos, solo toca `infrastructure` y `main`.
- ➖ Más archivos que un script único. Asumido: el proyecto es una referencia de buenas prácticas.
- ➖ TypeScript fijado en 6.0.x: typescript-eslint aún no soporta TS 7.
