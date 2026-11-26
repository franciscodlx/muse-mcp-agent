import type { Note } from '../../domain/notes/note.js';
import type { NoteRepository } from '../../domain/notes/note-repository.js';

/** Implementación en memoria: tests y modo efímero (`NOTES_STORAGE=memory`). */
export class InMemoryNoteRepository implements NoteRepository {
  private readonly notes = new Map<string, Note>();

  save(note: Note): Promise<void> {
    this.notes.set(note.id, note);
    return Promise.resolve();
  }

  findById(id: string): Promise<Note | null> {
    return Promise.resolve(this.notes.get(id) ?? null);
  }

  findAll(): Promise<Note[]> {
    return Promise.resolve([...this.notes.values()]);
  }

  delete(id: string): Promise<boolean> {
    return Promise.resolve(this.notes.delete(id));
  }
}
