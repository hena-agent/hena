/** Collects an async iterable into an array. */
export async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const all: T[] = [];
  for await (const item of items) {
    all.push(item);
  }
  return all;
}

/** A manually-driven ReadableStream that stays open until closed or errored. */
export function createPushableStream<T>(): {
  stream: ReadableStream<T>;
  push: (value: T) => void;
  close: () => void;
  error: (reason: unknown) => void;
} {
  let controller: ReadableStreamDefaultController<T> | undefined;
  const stream = new ReadableStream<T>({
    start(c: ReadableStreamDefaultController<T>): void {
      controller = c;
    },
  });
  return {
    stream,
    push: (value: T): void => controller?.enqueue(value),
    close: (): void => controller?.close(),
    error: (reason: unknown): void => controller?.error(reason),
  };
}
