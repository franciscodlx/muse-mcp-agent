# ADR 0003 — Meta Muse detrás de puertos del dominio

- **Estado**: aceptada · 2026-11-26

## Contexto

Las capacidades creativas (segunda opinión, visión, generación de imágenes) las da la Meta Model API (`https://api.meta.ai/v1`): `muse-spark-1.3` por `/chat/completions` (OpenAI-compatible) y `muse-image-1.0` por `/images/generations`. Es el mismo contrato que ya usan `muse/imagify-studio`, `muse/lensify-vision` y `muse/voicify-note`.

## Decisión

- `@muse-agent/muse-client`: cliente propio con `fetch` nativo, sin SDK de OpenAI. Timeout por intento, reintentos con backoff + jitter solo para 429/5xx/red, errores tipados (`MuseApiError` con `status`, `code`, `retryable`).
- El dominio del servidor define puertos neutros (`Advisor`, `ImageAnalyzer`, `ImageGenerator`); `infrastructure/muse` los implementa como **Anti-Corruption Layer**, traduciendo `MuseApiError` a `UpstreamError`.
- Sin `MODEL_API_KEY` el servidor arranca igual: los puertos devuelven un error explicativo y las notas siguen funcionando.

## Consecuencias

- ✅ Cambiar de proveedor de imágenes es implementar un puerto.
- ✅ El cliente se prueba con un `fetch` falso, sin red.
- ➖ Duplicamos parte del cliente que ya existe en las apps de `muse/` (Deno). Es intencionado: entornos distintos (Deno Edge Functions vs Node).
