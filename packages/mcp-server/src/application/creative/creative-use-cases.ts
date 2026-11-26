import { NotFoundError, ValidationError } from '../../domain/shared/errors.js';
import type {
  Advisor,
  Effort,
  ImageAnalyzer,
  ImageGenerationRequest,
  ImageGenerator,
  ImageInput,
  ImageStore,
  StoredImage,
} from '../../domain/creative/ports.js';

export class AskMuse {
  constructor(private readonly advisor: Advisor) {}

  execute(input: {
    question: string;
    context?: string;
    effort: Effort;
    signal?: AbortSignal;
  }): Promise<string> {
    return this.advisor.ask(input);
  }
}

export interface GenerateImageOutput {
  image: StoredImage;
  revisedPrompt: string | null;
}

/** Genera una imagen y la persiste: el agente recibe un id, no megabytes de base64. */
export class GenerateImage {
  constructor(
    private readonly generator: ImageGenerator,
    private readonly store: ImageStore,
  ) {}

  async execute(request: ImageGenerationRequest): Promise<GenerateImageOutput> {
    const generated = await this.generator.generate(request);
    const image = await this.store.save({ bytes: generated.bytes, mimeType: generated.mimeType });
    return { image, revisedPrompt: generated.revisedPrompt };
  }
}

export type DescribeImageInput = ({ imageId: string } | { url: string }) & {
  question: string;
  signal?: AbortSignal;
};

export class DescribeImage {
  constructor(
    private readonly analyzer: ImageAnalyzer,
    private readonly store: ImageStore,
  ) {}

  async execute(input: DescribeImageInput): Promise<string> {
    const image = await this.resolve(input);
    return this.analyzer.describe(image, input.question, input.signal);
  }

  private async resolve(input: DescribeImageInput): Promise<ImageInput> {
    if ('url' in input) {
      if (!/^https:\/\//i.test(input.url)) throw new ValidationError('Solo se aceptan URLs https://.');
      return { kind: 'url', url: input.url };
    }
    const stored = await this.store.load(input.imageId);
    if (!stored) {
      throw new NotFoundError('Imagen', input.imageId, 'Usa el id que devolvió muse_generate_image.');
    }
    return { kind: 'bytes', bytes: stored.bytes, mimeType: stored.mimeType };
  }
}

export class ListImages {
  constructor(private readonly store: ImageStore) {}

  execute(): Promise<StoredImage[]> {
    return this.store.list();
  }
}

export class LoadImage {
  constructor(private readonly store: ImageStore) {}

  async execute(id: string): Promise<StoredImage & { bytes: Uint8Array }> {
    const image = await this.store.load(id);
    if (!image) throw new NotFoundError('Imagen', id);
    return image;
  }
}
