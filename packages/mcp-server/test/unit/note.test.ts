import { describe, expect, it } from 'vitest';

import { createNote, relevance } from '../../src/domain/notes/note.js';
import { ValidationError } from '../../src/domain/shared/errors.js';

const now = new Date('2026-01-01T00:00:00Z');

describe('createNote', () => {
  it('normaliza título, cuerpo y etiquetas', () => {
    const note = createNote({
      id: '1',
      title: '  Paleta  ',
      body: ' azul ',
      tags: ['Marca', 'marca ', ' web'],
      now,
    });

    expect(note).toMatchObject({ title: 'Paleta', body: 'azul', tags: ['marca', 'web'] });
    expect(Object.isFrozen(note)).toBe(true);
  });

  it.each([
    [{ title: '   ' }, /título/],
    [{ title: 'x'.repeat(201) }, /título supera/],
    [{ tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }, /etiquetas/],
  ])('rechaza datos inválidos %#', (overrides, message) => {
    expect(() => createNote({ id: '1', title: 'ok', body: '', now, ...overrides })).toThrow(ValidationError);
    expect(() => createNote({ id: '1', title: 'ok', body: '', now, ...overrides })).toThrow(message);
  });
});

describe('relevance', () => {
  const note = createNote({
    id: '1',
    title: 'Guía de marca',
    body: 'Usar azul y tipografía Inter',
    tags: ['marca'],
    now,
  });

  it('puntúa más alto una coincidencia en el título que en el cuerpo', () => {
    expect(relevance(note, 'guía')).toBeGreaterThan(relevance(note, 'azul'));
  });

  it('devuelve 0 si no hay coincidencias', () => {
    expect(relevance(note, 'ballena')).toBe(0);
  });
});
