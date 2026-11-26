import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createNote } from '../../src/domain/notes/note.js';
import { JsonFileNoteRepository } from '../../src/infrastructure/persistence/json-file-note-repository.js';

describe('JsonFileNoteRepository', () => {
  let dir: string;
  let file: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'notes-'));
    file = join(dir, 'nested', 'notes.json');
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const note = (id: string) => createNote({ id, title: `Nota ${id}`, body: 'x', now: new Date() });

  it('persiste y relee notas entre instancias (fechas incluidas)', async () => {
    await new JsonFileNoteRepository(file).save(note('a'));

    const reloaded = await new JsonFileNoteRepository(file).findById('a');

    expect(reloaded?.title).toBe('Nota a');
    expect(reloaded?.createdAt).toBeInstanceOf(Date);
  });

  it('serializa escrituras concurrentes sin perder ninguna', async () => {
    const repo = new JsonFileNoteRepository(file);

    await Promise.all(Array.from({ length: 20 }, (_, i) => repo.save(note(String(i)))));

    expect(await repo.findAll()).toHaveLength(20);
    const raw = JSON.parse(await readFile(file, 'utf8')) as { version: number };
    expect(raw.version).toBe(1);
  });

  it('delete informa si la nota existía', async () => {
    const repo = new JsonFileNoteRepository(file);
    await repo.save(note('a'));

    expect(await repo.delete('a')).toBe(true);
    expect(await repo.delete('a')).toBe(false);
  });
});
