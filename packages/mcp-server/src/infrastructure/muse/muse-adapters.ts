import { MuseApiError, type MuseClient } from '@muse-agent/muse-client';

import type {
  Advisor,
  Effort,
  GeneratedImage,
  ImageAnalyzer,
  ImageGenerationRequest,
  ImageGenerator,
  ImageInput,
} from '../../domain/creative/ports.js';
import { UpstreamError } from '../../domain/shared/errors.js';

/**
 * Adaptadores Muse → puertos del dominio (Anti-Corruption Layer).
 * Traducen los errores del proveedor a `UpstreamError`, así el resto del
 * sistema nunca conoce `MuseApiError`.
 */
async function translateErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!(error instanceof MuseApiError)) throw error;
    throw new UpstreamError(describe(error), error.retryable, { cause: error });
  }
}

function describe(error: MuseApiError): string {
  if (error.isContentPolicy) return 'Muse rechazó la petición por su política de contenido. Reformúlala.';
  if (error.status === 401 || error.status === 403) return 'Muse: credenciales inválidas (MODEL_API_KEY).';
  if (error.status === 429) return 'Muse: límite de peticiones alcanzado. Reintenta en un momento.';
  return error.message;
}

const ADVISOR_INSTRUCTIONS = `Eres Muse, un modelo consultado por otro agente de IA como segunda opinión.
Responde de forma directa y concreta, sin preámbulos. Si la pregunta es ambigua, indica
qué supuesto tomas. Responde en el idioma de la pregunta.`;

export class MuseAdvisor implements Advisor {
  constructor(private readonly client: MuseClient) {}

  ask(input: { question: string; context?: string; effort: Effort; signal?: AbortSignal }): Promise<string> {
    const user = input.context
      ? `<context>\n${input.context}\n</context>\n\n${input.question}`
      : input.question;

    return translateErrors(async () => {
      const result = await this.client.chat({
        messages: [
          { role: 'developer', content: ADVISOR_INSTRUCTIONS },
          { role: 'user', content: user },
        ],
        reasoningEffort: input.effort,
        ...(input.signal && { signal: input.signal }),
      });
      return result.text;
    });
  }
}

export class MuseImageAnalyzer implements ImageAnalyzer {
  constructor(private readonly client: MuseClient) {}

  describe(image: ImageInput, question: string, signal?: AbortSignal): Promise<string> {
    return translateErrors(async () => {
      const result = await this.client.describeImage(image, question, signal ? { signal } : {});
      return result.text;
    });
  }
}

export class MuseImageGenerator implements ImageGenerator {
  constructor(
    private readonly client: MuseClient,
    /** Identificador seudónimo del usuario final (lo pide Meta para detectar abuso). */
    private readonly endUserId: string,
  ) {}

  generate(request: ImageGenerationRequest): Promise<GeneratedImage> {
    return translateErrors(() =>
      this.client.generateImage({
        prompt: request.prompt,
        aspectRatio: request.aspectRatio,
        reasoning: request.detail,
        endUserId: this.endUserId,
        ...(request.signal && { signal: request.signal }),
      }),
    );
  }
}
