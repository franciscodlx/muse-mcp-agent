/**
 * Error base de la aplicación. Todos los errores propios llevan un `code` estable
 * que se puede usar para mapear respuestas sin comparar mensajes.
 */
export abstract class AppError extends Error {
  abstract readonly code: string;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** La configuración (variables de entorno) es inválida o incompleta. */
export class ConfigError extends AppError {
  readonly code = 'CONFIG_ERROR';
}

/** Extrae un mensaje legible de cualquier valor lanzado. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Error desconocido';
}
