/**
 * Puertos de las capacidades creativas. El dominio no sabe que detrás está Muse:
 * se podría cambiar de proveedor implementando estas interfaces.
 */

export type AspectRatio = '1:1' | '3:2' | '2:3' | '16:9' | '9:16';
export type Effort = 'low' | 'medium' | 'high';
export type ImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ImageGenerationRequest {
  prompt: string;
  aspectRatio: AspectRatio;
  /** `low` = rápido; `high` = el modelo planifica la composición antes de dibujar. */
  detail: 'low' | 'high';
  signal?: AbortSignal;
}

export interface RawImage {
  bytes: Uint8Array;
  mimeType: ImageMimeType;
}

export interface GeneratedImage extends RawImage {
  revisedPrompt: string | null;
}

export interface ImageGenerator {
  generate(request: ImageGenerationRequest): Promise<GeneratedImage>;
}

export type ImageInput = ({ kind: 'bytes' } & RawImage) | { kind: 'url'; url: string };

export interface ImageAnalyzer {
  describe(image: ImageInput, question: string, signal?: AbortSignal): Promise<string>;
}

/** Un segundo modelo al que consultar (segunda opinión, lluvia de ideas…). */
export interface Advisor {
  ask(input: { question: string; context?: string; effort: Effort; signal?: AbortSignal }): Promise<string>;
}

export interface StoredImage {
  id: string;
  mimeType: ImageMimeType;
  sizeBytes: number;
  createdAt: Date;
  /** Ruta absoluta en disco, útil para el usuario humano. */
  location: string;
}

export interface ImageStore {
  save(image: RawImage): Promise<StoredImage>;
  load(id: string): Promise<(StoredImage & { bytes: Uint8Array }) | null>;
  list(): Promise<StoredImage[]>;
}
