import {
  PsnAdapterError,
  PsnAuthExpiredError,
  PsnBudgetExceededError,
  PsnProfileNotFoundError,
  PsnProfilePrivateError,
  PsnRateLimitError,
  PsnUpstreamBlockedError,
} from "../errors";

export interface RateLimiterOptions {
  readonly maxRequestsPerWindow?: number;
  readonly windowMs?: number;
  readonly minIntervalMs?: number;
  readonly maxQueueSize?: number;
}

export interface RetryOptions {
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
  readonly signal?: AbortSignal;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new PsnAdapterError("PSN_UNAVAILABLE", "Requisição cancelada por timeout upstream.", {
      httpStatus: 504,
    });
  }
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(
      new PsnAdapterError("PSN_UNAVAILABLE", "Requisição cancelada por timeout upstream.", {
        httpStatus: 504,
      }),
    );
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(
        new PsnAdapterError("PSN_UNAVAILABLE", "Requisição cancelada por timeout upstream.", {
          httpStatus: 504,
        }),
      );
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Limitador conservador de chamadas PSN com fila limitada, suporte a AbortSignal e teto por janela.
 * Retries/backoff devem ocorrer FORA de `schedule()` para evitar Head-of-Line Blocking (`RT-02`).
 */
export class ConservativeRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly minIntervalMs: number;
  private readonly maxQueueSize: number;
  private timestamps: number[] = [];
  private lastRequestAt = 0;
  private pendingCount = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(options?: RateLimiterOptions) {
    this.maxRequests = options?.maxRequestsPerWindow ?? 240;
    this.windowMs = options?.windowMs ?? 15 * 60 * 1000;
    this.minIntervalMs = options?.minIntervalMs ?? 350;
    this.maxQueueSize = options?.maxQueueSize ?? 25;
  }

  getQueueDepth(): number {
    return this.pendingCount;
  }

  async schedule<T>(task: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    throwIfAborted(signal);
    if (this.pendingCount >= this.maxQueueSize) {
      throw new PsnRateLimitError(5);
    }
    this.pendingCount += 1;

    const run = async (): Promise<T> => {
      throwIfAborted(signal);

      const now = Date.now();
      this.timestamps = this.timestamps.filter((ts) => now - ts < this.windowMs);

      if (this.timestamps.length >= this.maxRequests) {
        const oldest = this.timestamps[0] ?? now;
        const waitForWindow = Math.max(0, this.windowMs - (now - oldest));
        if (waitForWindow > 10_000) {
          throw new PsnRateLimitError(Math.ceil(waitForWindow / 1000));
        }
        await sleep(waitForWindow, signal);
      }

      const sinceLast = Date.now() - this.lastRequestAt;
      if (sinceLast < this.minIntervalMs) {
        await sleep(this.minIntervalMs - sinceLast, signal);
      }

      throwIfAborted(signal);

      this.lastRequestAt = Date.now();
      this.timestamps.push(this.lastRequestAt);
      return raceWithAbort(task(signal), signal);
    };

    const next = this.queue.then(run, run);
    const settled = next.finally(() => {
      this.pendingCount = Math.max(0, this.pendingCount - 1);
    });
    this.queue = settled.then(
      () => undefined,
      () => undefined,
    );
    return raceWithAbort(settled, signal);
  }
}

export async function withRateLimitRetry<T>(
  fn: (signal?: AbortSignal) => Promise<T>,
  maxRetriesOrOptions: number | RetryOptions = 2,
  baseDelayMsArg = 1000,
): Promise<T> {
  const opts: RetryOptions =
    typeof maxRetriesOrOptions === "number"
      ? { maxRetries: maxRetriesOrOptions, baseDelayMs: baseDelayMsArg }
      : maxRetriesOrOptions;

  const maxRetries = opts.maxRetries ?? 2;
  const baseDelayMs = opts.baseDelayMs ?? 1000;
  const signal = opts.signal;

  let attempt = 0;
  while (true) {
    throwIfAborted(signal);
    try {
      return await fn(signal);
    } catch (err) {
      if (
        err instanceof PsnBudgetExceededError ||
        err instanceof PsnProfileNotFoundError ||
        err instanceof PsnProfilePrivateError ||
        err instanceof PsnAuthExpiredError ||
        err instanceof PsnUpstreamBlockedError
      ) {
        throw err;
      }

      const parsed = classifyPsnHttpError(err);
      if (parsed instanceof PsnRateLimitError && attempt < maxRetries) {
        throwIfAborted(signal);
        const waitMs = parsed.retryAfterSeconds
          ? Math.min(parsed.retryAfterSeconds * 1000, 15_000)
          : baseDelayMs * Math.pow(2, attempt);
        attempt += 1;
        await sleep(waitMs, signal);
        continue;
      }
      throw parsed;
    }
  }
}

export function extractHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as Record<string, unknown>;
  for (const candidate of [
    record.httpStatus,
    record.statusCode,
    record.status,
    (record.response as Record<string, unknown> | undefined)?.status,
    (record.response as Record<string, unknown> | undefined)?.statusCode,
  ]) {
    if (typeof candidate === "number" && Number.isInteger(candidate)) {
      return candidate;
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : undefined;
}

export function extractRetryAfterSeconds(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const resp = (err as Record<string, unknown>).response as Record<string, unknown> | undefined;
    const headers = (resp?.headers ?? (err as Record<string, unknown>).headers) as
      | Record<string, unknown>
      | undefined;
    const rawHeader = headers?.["retry-after"] ?? headers?.["Retry-After"];
    if (typeof rawHeader === "string" || typeof rawHeader === "number") {
      const parsed = Number(rawHeader);
      if (Number.isFinite(parsed) && parsed > 0) return Math.ceil(parsed);
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const retryMatch = msg.match(/retry[-_ ]?after[^0-9]*(\d+)/i);
  return retryMatch ? Number(retryMatch[1]) : undefined;
}

export function classifyPsnHttpError(err: unknown): Error {
  if (err instanceof PsnAdapterError) {
    return err;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  const status = extractHttpStatus(err);

  if (msg.includes("Unexpected token '<'") || lower.includes("<html")) {
    return new PsnUpstreamBlockedError("Gateway/WAF da PSN retornou HTML em vez de JSON", err);
  }
  if (status === 429 || lower.includes("too many requests")) {
    return new PsnRateLimitError(extractRetryAfterSeconds(err), err);
  }
  if (status === 401 || lower.includes("unauthorized")) {
    return new PsnAuthExpiredError("Sessão ou token PSN rejeitado (HTTP 401)", err);
  }
  return err instanceof Error ? err : new Error(msg);
}

export async function withTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label = "Chamada upstream PSN",
): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new PsnAdapterError("PSN_UNAVAILABLE", `${label} excedeu o limite de ${timeoutMs}ms.`, {
          httpStatus: 504,
        }),
      );
    }, timeoutMs);
    timer.unref?.();
  });

  try {
    return await Promise.race([operation(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(
        new PsnAdapterError("PSN_UNAVAILABLE", "Requisição cancelada por timeout upstream.", {
          httpStatus: 504,
        }),
      );
      return;
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    timer.unref?.();

    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new PsnAdapterError("PSN_UNAVAILABLE", "Requisição cancelada por timeout upstream.", {
          httpStatus: 504,
        }),
      );
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
