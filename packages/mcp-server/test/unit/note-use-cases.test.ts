import { beforeEach, describe, expect, it } from 'vitest';

import { CreateNote, DeleteNote, GetNote, SearchNotes } from '../../src/application/index.js';
import { NotFoundError } from '../../src/domain/shared/errors.js';
import { InMemoryNoteRepository } from '../../src/infrastructure/persistence/in-memory-note-repository.js';
import { FixedClock, SequentialIds } from '../support/fakes.js';

describe('casos de uso de notas', () => {
  let repo: InMemoryNoteRepository;
  let clock: FixedClock;
  let create: CreateNote;

  beforeEach(() => {
    repo = new InMemoryNoteRepository();
    clock = new FixedClock();
    create = new CreateNote(repo, new SequentialIds(), clock);
  });

  it('SearchNotes ordena por relevancia y luego por recencia, respetando limit', async () => {
    await create.execute({ title: 'Logo', body: 'versión azul' });
    clock.advance(1000);
    await create.execute({ title: 'Paleta azul', body: 'colores' });
    clock.advance(1000);
    await create.execute({ title: 'Otra', body: 'azul también' });

    const result = await new SearchNotes(repo).execute({ query: 'azul', limit: 2 });

    expect(result.total).toBe(3);
    expect(result.notes.map((n) => n.title)).toEqual(['Paleta azul', 'Otra']);
  });

  it('SearchNotes filtra por etiqueta', async () => {
    await create.execute({ title: 'A', body: '', tags: ['web'] });
    await create.execute({ title: 'B', body: '', tags: ['print'] });

    const result = await new SearchNotes(repo).execute({ tag: 'WEB', limit: 10 });

    expect(result.notes.map((n) => n.title)).toEqual(['A']);
  });

  it('GetNote y DeleteNote lanzan NotFoundError con una pista accionable', async () => {
    await expect(new GetNote(repo).execute('nope')).rejects.toThrow(NotFoundError);
    await expect(new DeleteNote(repo).execute('nope')).rejects.toThrow(/notes_search/);
  });
});
