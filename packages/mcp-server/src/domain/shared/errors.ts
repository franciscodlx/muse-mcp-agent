import { AppError } from '@muse-agent/shared';

/** Error de negocio: el llamador puede corregirlo (no es un fallo del sistema). */
export abstract class DomainError extends AppError {}

export class ValidationError extends DomainError {
  readonly code = 'VALIDATION_ERROR';
}

export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';

  constructor(
    readonly entity: string,
    readonly id: string,
    hint?: string,
  ) {
    super(`${entity} "${id}" no existe.${hint ? ` ${hint}` : ''}`);
  }
}

/** Un servicio externo (p. ej. Muse) rechazó o no pudo atender la petición. */
export class UpstreamError extends DomainError {
  readonly code = 'UPSTREAM_ERROR';

  constructor(
    message: string,
    readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
