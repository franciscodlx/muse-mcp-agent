/** Error devuelto por la Meta Model API (o por la red al hablar con ella). */
export class MuseApiError extends Error {
  readonly code: string;

  constructor(
    message: string,
    readonly status?: number,
    code?: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'MuseApiError';
    this.code = code ?? (status === undefined ? 'network_error' : `http_${status}`);
  }

  /** 429, 5xx y fallos de red son transitorios; un 4xx (prompt inválido, política…) no. */
  get retryable(): boolean {
    if (this.status === undefined) return this.code === 'network_error' || this.code === 'timeout';
    return this.status === 429 || this.status >= 500;
  }

  get isContentPolicy(): boolean {
    return this.code === 'content_policy_violation';
  }
}

/** Convierte una respuesta no-2xx en `MuseApiError`, leyendo el cuerpo `{ error: { code, message } }`. */
export async function toMuseApiError(response: Response, operation: string): Promise<MuseApiError> {
  const text = await response.text();
  let code: string | undefined;
  let detail = text.slice(0, 300);
  try {
    const body = JSON.parse(text) as { error?: { code?: string; message?: string } };
    code = body.error?.code;
    detail = body.error?.message ?? detail;
  } catch {
    // Cuerpo no JSON: nos quedamos con el texto truncado.
  }
  return new MuseApiError(`Muse ${operation} falló (${response.status}): ${detail}`, response.status, code);
}
