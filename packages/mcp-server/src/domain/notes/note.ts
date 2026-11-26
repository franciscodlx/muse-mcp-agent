import { ValidationError } from '../shared/errors.js';

export const NOTE_LIMITS = {
  titleMax: 200,
  bodyMax: 20_000,
  tagsMax: 10,
  tagMax: 40,
} as const;

/** Nota de conocimiento del agente: memoria persistente entre sesiones. */
export interface Note {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewNoteProps {
  id: string;
  title: string;
  body: string;
  tags?: readonly string[];
  now: Date;
}

/** Normaliza etiquetas: minúsculas, sin espacios extremos, sin duplicados, orden estable. */
export function normalizeTags(tags: readonly string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))].sort();
}

/** Fábrica con invariantes: no existe una `Note` inválida en el sistema. */
export function createNote(props: NewNoteProps): Note {
  const title = props.title.trim();
  const body = props.body.trim();
  const tags = normalizeTags(props.tags ?? []);

  if (!title) throw new ValidationError('El título no puede estar vacío.');
  if (title.length > NOTE_LIMITS.titleMax) {
    throw new ValidationError(`El título supera ${NOTE_LIMITS.titleMax} caracteres.`);
  }
  if (body.length > NOTE_LIMITS.bodyMax) {
    throw new ValidationError(`El cuerpo supera ${NOTE_LIMITS.bodyMax} caracteres.`);
  }
  if (tags.length > NOTE_LIMITS.tagsMax)
    throw new ValidationError(`Máximo ${NOTE_LIMITS.tagsMax} etiquetas.`);
  const longTag = tags.find((tag) => tag.length > NOTE_LIMITS.tagMax);
  if (longTag) throw new ValidationError(`La etiqueta "${longTag}" supera ${NOTE_LIMITS.tagMax} caracteres.`);

  return Object.freeze({ id: props.id, title, body, tags, createdAt: props.now, updatedAt: props.now });
}

/** Puntuación de relevancia simple (título pesa más que cuerpo). 0 = no coincide. */
export function relevance(note: Note, query: string): number {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return 1;

  const title = note.title.toLowerCase();
  const body = note.body.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (title.includes(term)) score += 3;
    if (body.includes(term)) score += 1;
    if (note.tags.includes(term)) score += 2;
  }
  return score;
}
