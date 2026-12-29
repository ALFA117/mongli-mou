/*
 * Lo mínimo para llamar a un route handler de Next.js desde node:test (no es un archivo de pruebas).
 * Las rutas esperan a connection(), que fuera de una petición de Next lanza. Impórtalo ANTES que las rutas: Next toma
 * AsyncLocalStorage de globalThis al cargarse.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createRequire } from "node:module";

(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;

type Storage = { run<T>(store: unknown, fn: () => T): T };

/** Lo que las rutas dejaron para después de responder, con after(). */
const pending: (() => unknown)[] = [];
const afterContext = { after: (task: () => unknown) => void pending.push(task) };

/** Corre lo que quedó pendiente, como haría Next al terminar la respuesta. */
export async function runAfter(): Promise<void> {
  while (pending.length > 0) await pending.shift()?.();
}

/** Como si el proceso se cayera después de responder: lo pendiente se pierde. */
export function dropAfter(): void {
  pending.length = 0;
}

/** Corre `fn` como si Next atendiera una petición. */
export function inRequest<T>(fn: () => T): T {
  const load = createRequire(import.meta.url);
  const { workAsyncStorage } = load("next/dist/server/app-render/work-async-storage.external") as { workAsyncStorage: Storage };
  const { workUnitAsyncStorage } = load("next/dist/server/app-render/work-unit-async-storage.external") as { workUnitAsyncStorage: Storage };
  return workAsyncStorage.run({ route: "/prueba", afterContext }, () => workUnitAsyncStorage.run({ type: "request", phase: "action" }, fn));
}
