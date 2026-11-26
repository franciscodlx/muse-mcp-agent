import type {
  Advisor,
  GeneratedImage,
  ImageAnalyzer,
  ImageGenerationRequest,
  ImageGenerator,
  ImageInput,
} from '../../src/domain/creative/ports.js';
import type { Clock, IdGenerator } from '../../src/domain/shared/ports.js';

export class FixedClock implements Clock {
  constructor(private current = new Date('2026-01-01T00:00:00.000Z')) {}
  now(): Date {
    return this.current;
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export class SequentialIds implements IdGenerator {
  private n = 0;
  next(): string {
    this.n += 1;
    return `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`;
  }
}

export class FakeAdvisor implements Advisor {
  readonly calls: Parameters<Advisor['ask']>[0][] = [];
  async ask(input: Parameters<Advisor['ask']>[0]): Promise<string> {
    this.calls.push(input);
    return `respuesta a: ${input.question}`;
  }
}

export class FakeImageGenerator implements ImageGenerator {
  readonly requests: ImageGenerationRequest[] = [];
  async generate(request: ImageGenerationRequest): Promise<GeneratedImage> {
    this.requests.push(request);
    return {
      bytes: new TextEncoder().encode('jpeg-bytes'),
      mimeType: 'image/jpeg',
      revisedPrompt: 'revisado',
    };
  }
}

export class FakeImageAnalyzer implements ImageAnalyzer {
  readonly inputs: ImageInput[] = [];
  async describe(image: ImageInput, question: string): Promise<string> {
    this.inputs.push(image);
    return `descripción (${image.kind}): ${question}`;
  }
}
