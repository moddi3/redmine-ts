export interface BodyReads {
  read: number;
  cancelled: boolean;
  status?: number;
  /** Resolves once the handler has read this many bytes, or can read no more. */
  readTo(bytes: number): Promise<void>;
}

type Handler = (request: Request) => Promise<Response>;

export interface WatchedHandler {
  handle: Handler;
  bodies: Array<BodyReads>;
}

/** Wraps a handler so a test sees, per request, how much of the body the handler read. */
export function watchBodyReads(handle: Handler): WatchedHandler {
  const bodies: Array<BodyReads> = [];
  const watched = async (request: Request): Promise<Response> => {
    if (request.body === null) {
      return handle(request);
    }
    const reader: ReadableStreamDefaultReader<Uint8Array> = request.body.getReader();
    const waiting = new Set<() => void>();
    let over = false;
    const changed = (): void => {
      for (const wake of waiting) {
        wake();
      }
      waiting.clear();
    };
    const body: BodyReads = {
      read: 0,
      cancelled: false,
      async readTo(bytes) {
        while (body.read < bytes && !over) {
          await new Promise<void>((resolve) => {
            waiting.add(resolve);
          });
        }
      },
    };
    bodies.push(body);
    const stream = new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          try {
            const chunk = await reader.read();
            if (chunk.done) {
              over = true;
              controller.close();
            } else {
              body.read += chunk.value.byteLength;
              controller.enqueue(chunk.value);
            }
          } catch (error) {
            over = true;
            throw error;
          } finally {
            changed();
          }
        },
        async cancel(reason) {
          body.cancelled = true;
          over = true;
          changed();
          await reader.cancel(reason);
        },
      },
      { highWaterMark: 0 },
    );
    const response = await handle(
      new Request(request.url, {
        method: request.method,
        headers: request.headers,
        signal: request.signal,
        body: stream,
        duplex: "half",
      }),
    );
    body.status = response.status;
    return response;
  };
  return { handle: watched, bodies };
}
