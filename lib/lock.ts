import 'server-only';

type G = typeof globalThis & { __onetakeLocks?: Map<string, Promise<void>> };
const g = globalThis as G;
const locks = (g.__onetakeLocks ??= new Map<string, Promise<void>>());

export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();

  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  locks.set(key, chained);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === chained) locks.delete(key);
  }
}
