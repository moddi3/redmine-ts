const PROGRESS_BYTES = 128 * 1024;
const STALL_MS = 5000;
const LINGER_MS = 5000;
/** setTimeout fires at once for a longer delay. */
const MAX_TIMER_MS = 2 ** 31 - 1;
const GROWTH_STEP = 1024 * 1024;

export const RETRY_AFTER_SECONDS: number = STALL_MS / 1000;

export type BodyRefusal =
  | "length"
  | "too_large"
  | "over_budget"
  | "stalled"
  | "late"
  | "unreadable";

export type BodyRead =
  | { readonly kind: "json"; readonly value: unknown }
  | { readonly kind: "other"; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly kind: "refused"; readonly refusal: BodyRefusal; readonly limit: number };

export interface BodyBudget {
  read(headers: Headers, stream: ReadableStream<Uint8Array>): Promise<BodyRead>;
}

export interface BodyBudgetOptions {
  readonly limit: number;
  readonly timeoutMs: number;
  readonly maxBody: number;
  readonly free: number;
}

type Chunk = Awaited<ReturnType<ReadableStreamDefaultReader<Uint8Array>["read"]>>;

interface Holder {
  held: number;
  progressAt: number;
  ended?: "stalled" | "late";
  wake?: () => void;
}

export function createBodyBudget({
  limit,
  timeoutMs,
  maxBody,
  free,
}: BodyBudgetOptions): BodyBudget {
  if (typeof limit !== "number" || !(limit >= 0)) {
    throw new RangeError(`maxBodyBytesInFlight must be a number of bytes, got ${String(limit)}`);
  }
  if (typeof timeoutMs !== "number" || !(timeoutMs >= 1 && timeoutMs <= MAX_TIMER_MS)) {
    throw new RangeError(
      `bodyTimeoutMs must be a number of milliseconds from 1 to ${MAX_TIMER_MS}, got ${String(timeoutMs)}`,
    );
  }
  const largest = Math.min(maxBody, limit + free);
  const holders = new Set<Holder>();

  function acquire(holder: Holder, bytes: number, now: number): boolean {
    let used = 0;
    for (const other of holders) {
      used += other.held;
    }
    if (used + bytes > limit) {
      const stalled = [...holders]
        .filter((other) => other !== holder && now - other.progressAt > STALL_MS)
        .sort((a, b) => a.progressAt - b.progressAt);
      const freeable = stalled.reduce((sum, other) => sum + other.held, 0);
      if (used - freeable + bytes > limit) {
        return false;
      }
      for (const other of stalled) {
        if (used + bytes <= limit) {
          break;
        }
        used -= other.held;
        holders.delete(other);
        other.ended ??= "stalled";
        other.wake?.();
      }
    }
    holder.held += bytes;
    holders.add(holder);
    return true;
  }

  const refused = (refusal: BodyRefusal): BodyRead => ({
    kind: "refused",
    refusal,
    limit:
      refusal === "late"
        ? timeoutMs
        : refusal === "length" || refusal === "too_large"
          ? largest
          : limit,
  });

  return {
    async read(headers, stream) {
      const declared = Number(headers.get("content-length"));
      if (declared > largest) {
        return refused("length");
      }
      const reader = stream.getReader();
      const lingering = (refusal: BodyRefusal): BodyRead => {
        linger(reader);
        return refused(refusal);
      };
      const holder: Holder = { held: 0, progressAt: 0 };
      const timer = setTimeout(() => {
        holder.ended ??= "late";
        holder.wake?.();
      }, timeoutMs);
      let bytes = new Uint8Array(0);
      let received = 0;
      let mark = 0;
      try {
        for (;;) {
          const next = reader.read();
          const chunk = await new Promise<Chunk | undefined>((resolve, reject) => {
            holder.wake = () => resolve(undefined);
            next.then(resolve, reject);
          });
          if (holder.ended) {
            return lingering(holder.ended);
          }
          if (chunk === undefined || chunk.done) {
            break;
          }
          const size = received + chunk.value.byteLength;
          if (size > largest) {
            return lingering("too_large");
          }
          if (size - mark >= PROGRESS_BYTES) {
            holder.progressAt = Date.now();
            mark = size;
          }
          if (size > bytes.length) {
            const room = grownBufferLength(
              bytes.length,
              size,
              size <= declared ? declared : largest,
              free,
            );
            const charge = room - free - holder.held;
            if (charge > 0) {
              const now = Date.now();
              if (holder.held === 0) {
                holder.progressAt = now;
                mark = size;
              }
              if (!acquire(holder, charge, now)) {
                return lingering("over_budget");
              }
            }
            const grown = new Uint8Array(room);
            grown.set(bytes.subarray(0, received));
            bytes = grown;
          }
          bytes.set(chunk.value, received);
          received = size;
        }
      } catch {
        return refused("unreadable");
      } finally {
        clearTimeout(timer);
        holders.delete(holder);
      }
      const body = bytes.subarray(0, received);
      try {
        return { kind: "json", value: JSON.parse(new TextDecoder().decode(body)) };
      } catch {
        return { kind: "other", bytes: body };
      }
    },
  };
}

function grownBufferLength(current: number, needed: number, ceiling: number, free: number): number {
  const grown =
    needed <= free ? Math.min(current * 2, free) : current + Math.min(current, GROWTH_STEP);
  return Math.min(ceiling, Math.max(needed, grown));
}

/** Cancelling at once would destroy the socket on Node before the answer is written. */
export function linger(reader: ReadableStreamDefaultReader<Uint8Array>): void {
  const timer = setTimeout(() => void reader.cancel().catch(() => undefined), LINGER_MS);
  const drain = async (): Promise<void> => {
    let chunk = await reader.read();
    while (!chunk.done) {
      chunk = await reader.read();
    }
  };
  const stop = (): void => clearTimeout(timer);
  drain().then(stop, stop);
}
