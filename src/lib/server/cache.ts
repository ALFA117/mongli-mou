/**
 * Caché en memoria con TTL y deduplicación de peticiones en curso.
 * Vive por proceso (en serverless dura lo que dure la instancia caliente).
 */

type Entry<T> = { value: T; expiresAt: number };

const store = new Map<string, Entry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit && hit.expiresAt > now) return hit.value;

  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const p = (async () => {
    try {
      const value = await load();
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      if (store.size > 500) {
        for (const [k, e] of store) if (e.expiresAt <= Date.now()) store.delete(k);
      }
      return value;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

export function clearCache(): void {
  store.clear();
  inflight.clear();
}
