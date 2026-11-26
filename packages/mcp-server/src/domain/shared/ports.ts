/** Reloj inyectable: el dominio nunca llama a `new Date()` directamente. */
export interface Clock {
  now(): Date;
}

/** Generador de identificadores inyectable (determinista en tests). */
export interface IdGenerator {
  next(): string;
}
