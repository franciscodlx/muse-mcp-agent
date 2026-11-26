import { join, resolve } from 'node:path';

import { MuseClient } from '@muse-agent/muse-client';

import {
  AskMuse,
  CreateNote,
  DeleteNote,
  DescribeImage,
  GenerateImage,
  GetNote,
  ListImages,
  ListNotes,
  LoadImage,
  SearchNotes,
  type UseCases,
} from '../application/index.js';
import type { Advisor, ImageAnalyzer, ImageGenerator } from '../domain/creative/ports.js';
import type { NoteRepository } from '../domain/notes/note-repository.js';
import { UpstreamError } from '../domain/shared/errors.js';
import { MuseAdvisor, MuseImageAnalyzer, MuseImageGenerator } from '../infrastructure/muse/muse-adapters.js';
import { InMemoryNoteRepository } from '../infrastructure/persistence/in-memory-note-repository.js';
import { JsonFileNoteRepository } from '../infrastructure/persistence/json-file-note-repository.js';
import { FileSystemImageStore } from '../infrastructure/storage/fs-image-store.js';
import { systemClock, uuidGenerator } from '../infrastructure/system/system.js';
import type { ServerConfig } from './config.js';

interface CreativePorts {
  advisor: Advisor;
  analyzer: ImageAnalyzer;
  generator: ImageGenerator;
}

/** Sin clave de Muse el servidor sigue siendo útil (notas); las tools muse_* explican qué falta. */
function unavailableMuse(): CreativePorts {
  const fail = (): never => {
    throw new UpstreamError(
      'Muse no está configurado: define MODEL_API_KEY en el entorno del servidor MCP.',
      false,
    );
  };
  return { advisor: { ask: fail }, analyzer: { describe: fail }, generator: { generate: fail } };
}

function museAdapters(config: ServerConfig): CreativePorts {
  if (!config.MODEL_API_KEY) return unavailableMuse();
  const client = new MuseClient({
    apiKey: config.MODEL_API_KEY,
    baseUrl: config.MUSE_BASE_URL,
    chatModel: config.MUSE_CHAT_MODEL,
    imageModel: config.MUSE_IMAGE_MODEL,
    imageOutputFormat: config.MUSE_IMAGE_FORMAT,
    timeoutMs: config.MUSE_TIMEOUT_MS,
  });
  return {
    advisor: new MuseAdvisor(client),
    analyzer: new MuseImageAnalyzer(client),
    generator: new MuseImageGenerator(client, config.MUSE_END_USER_ID),
  };
}

/**
 * Composition root: el ÚNICO lugar que conoce las implementaciones concretas.
 * Inyección de dependencias manual (sin contenedor IoC): explícita y fácil de seguir.
 */
export function buildUseCases(config: ServerConfig, overrides: Partial<CreativePorts> = {}): UseCases {
  const dataDir = resolve(config.DATA_DIR);
  const notes: NoteRepository =
    config.NOTES_STORAGE === 'memory'
      ? new InMemoryNoteRepository()
      : new JsonFileNoteRepository(join(dataDir, 'notes.json'));
  const images = new FileSystemImageStore(dataDir, uuidGenerator);
  const creative = { ...museAdapters(config), ...overrides };

  return {
    notes: {
      create: new CreateNote(notes, uuidGenerator, systemClock),
      search: new SearchNotes(notes),
      get: new GetNote(notes),
      delete: new DeleteNote(notes),
      list: new ListNotes(notes),
    },
    creative: {
      ask: new AskMuse(creative.advisor),
      generateImage: new GenerateImage(creative.generator, images),
      describeImage: new DescribeImage(creative.analyzer, images),
      listImages: new ListImages(images),
      loadImage: new LoadImage(images),
    },
  };
}
