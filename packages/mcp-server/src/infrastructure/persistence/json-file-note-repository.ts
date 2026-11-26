import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { z } from 'zod';

import type { Note } from '../../domain/notes/note.js';
import type { NoteRepository } from '../../domain/notes/note-repository.js';

const StoredNote = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  tags: z.array(z.string()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
const StoredFile = z.object({ version: z.literal(1), notes: z.array(StoredNote) });
type StoredFile = z.infer<typeof StoredFile>;

/**
 * Repositorio en un único archivo JSON. Suficiente para un agente personal:
 * - Escritura atómica (archivo temporal + rename): nunca deja el JSON a medias.
 * - Escrituras serializadas en una cola: sin condiciones de carrera entre tool calls paralelas.
 * - El contenido se valida al leer: un archivo editado a mano no rompe el dominio en silencio.
 */
export class JsonFileNoteRepository implements NoteRepository {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async save(note: Note): Promise<void> {
    await this.mutate((notes) => {
      const index = notes.findIndex((existing) => existing.id === note.id);
      if (index === -1) notes.push(note);
      else notes[index] = note;
      return undefined;
    });
  }

  async findById(id: string): Promise<Note | null> {
    return (await this.read()).find((note) => note.id === id) ?? null;
  }

  findAll(): Promise<Note[]> {
    return this.read();
  }

  delete(id: string): Promise<boolean> {
    return this.mutate((notes) => {
      const index = notes.findIndex((note) => note.id === id);
      if (index === -1) return false;
      notes.splice(index, 1);
      return true;
    });
  }

  // ---------------------------------------------------------------------------

  private mutate<T>(change: (notes: Note[]) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const notes = await this.read();
      const result = change(notes);
      await this.write(notes);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<Note[]> {
    let raw: string;
    try {
      raw = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    const parsed = StoredFile.parse(JSON.parse(raw));
    return parsed.notes.map((note) => ({
      ...note,
      createdAt: new Date(note.createdAt),
      updatedAt: new Date(note.updatedAt),
    }));
  }

  private async write(notes: Note[]): Promise<void> {
    const file: StoredFile = {
      version: 1,
      notes: notes.map((note) => ({
        ...note,
        tags: [...note.tags],
        createdAt: note.createdAt.toISOString(),
        updatedAt: note.updatedAt.toISOString(),
      })),
    };
    await mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tmp, `${JSON.stringify(file, null, 2)}\n`, 'utf8');
    await rename(tmp, this.filePath);
  }
}
