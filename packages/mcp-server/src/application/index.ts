import type {
  AskMuse,
  DescribeImage,
  GenerateImage,
  ListImages,
  LoadImage,
} from './creative/creative-use-cases.js';
import type { CreateNote, DeleteNote, GetNote, ListNotes, SearchNotes } from './notes/note-use-cases.js';

export * from './creative/creative-use-cases.js';
export * from './notes/note-use-cases.js';

/** Todo lo que la capa de presentación (MCP) puede invocar. */
export interface UseCases {
  notes: {
    create: CreateNote;
    search: SearchNotes;
    get: GetNote;
    delete: DeleteNote;
    list: ListNotes;
  };
  creative: {
    ask: AskMuse;
    generateImage: GenerateImage;
    describeImage: DescribeImage;
    listImages: ListImages;
    loadImage: LoadImage;
  };
}
