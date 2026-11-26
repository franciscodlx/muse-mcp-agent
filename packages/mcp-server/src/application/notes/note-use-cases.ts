import { NotFoundError } from '../../domain/shared/errors.js';
import type { Clock, IdGenerator } from '../../domain/shared/ports.js';
import { createNote, relevance, type Note } from '../../domain/notes/note.js';
import type { NoteRepository } from '../../domain/notes/note-repository.js';

const NOT_FOUND_HINT = 'Usa notes_search para encontrar ids válidos.';

export interface CreateNoteInput {
  title: string;
  body: string;
  tags?: string[];
}

export class CreateNote {
  constructor(
    private readonly notes: NoteRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateNoteInput): Promise<Note> {
    const note = createNote({ id: this.ids.next(), ...input, now: this.clock.now() });
    await this.notes.save(note);
    return note;
  }
}

export interface SearchNotesInput {
  query?: string;
  tag?: string;
  limit: number;
}

export interface SearchNotesOutput {
  total: number;
  notes: Note[];
}

export class SearchNotes {
  constructor(private readonly notes: NoteRepository) {}

  async execute({ query = '', tag, limit }: SearchNotesInput): Promise<SearchNotesOutput> {
    const wantedTag = tag?.trim().toLowerCase();
    const ranked = (await this.notes.findAll())
      .filter((note) => !wantedTag || note.tags.includes(wantedTag))
      .map((note) => ({ note, score: relevance(note, query) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || b.note.updatedAt.getTime() - a.note.updatedAt.getTime());

    return { total: ranked.length, notes: ranked.slice(0, limit).map(({ note }) => note) };
  }
}

export class GetNote {
  constructor(private readonly notes: NoteRepository) {}

  async execute(id: string): Promise<Note> {
    const note = await this.notes.findById(id);
    if (!note) throw new NotFoundError('Nota', id, NOT_FOUND_HINT);
    return note;
  }
}

export class DeleteNote {
  constructor(private readonly notes: NoteRepository) {}

  async execute(id: string): Promise<void> {
    const deleted = await this.notes.delete(id);
    if (!deleted) throw new NotFoundError('Nota', id, NOT_FOUND_HINT);
  }
}

export class ListNotes {
  constructor(private readonly notes: NoteRepository) {}

  execute(): Promise<Note[]> {
    return this.notes.findAll();
  }
}
