import type { Note } from './note.js';

/** Puerto de persistencia de notas. La implementación vive en infraestructura. */
export interface NoteRepository {
  save(note: Note): Promise<void>;
  findById(id: string): Promise<Note | null>;
  findAll(): Promise<Note[]>;
  /** Devuelve `true` si existía y se borró. */
  delete(id: string): Promise<boolean>;
}
