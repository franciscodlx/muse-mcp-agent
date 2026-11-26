export interface RetryOptions {
  /** Intentos totales (incluido el primero). */
  attempts: number;
  baseDelayMs: number;
  isRetryable: (error: unknown) => boolean;
  /** Inyectable para tests deterministas. */
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  signal?: AbortSignal;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Reintenta con backoff exponencial + jitter (recomendación de la doc de Muse para 429/5xx). */
export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const exhausted = attempt >= options.attempts;
      if (exhausted || options.signal?.aborted || !options.isRetryable(error)) throw error;
      const delay = options.baseDelayMs * 2 ** (attempt - 1) + random() * (options.baseDelayMs / 2);
      await sleep(delay);
    }
  }
}
