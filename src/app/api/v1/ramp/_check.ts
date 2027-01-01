/* Órdenes por las que nadie está preguntando. No es una ruta (no se llama route.ts). */

import type { Database } from "@/lib/server/db";
import type { QueuedEvent } from "@/lib/server/order-events";
import { recordChecked, type DueOrder } from "@/lib/server/order-store";
import { isEtherfuseOrder, readEtherfuseOrder } from "./_etherfuse";
import { readSelfTestOrder, requireServerSecret, withPaymentData } from "./_shared";

/**
 * Pregunta cómo va una orden guardada (a Etherfuse o, si la paga nuestra cuenta, a Horizon) y lo anota. Devuelve los
 * avisos para su app que quedaron guardados. Lanza un ApiError si no contestan: el reloj vuelve a preguntar.
 */
export async function checkOrder(db: Database, actor: string, due: DueOrder): Promise<QueuedEvent[]> {
  const order = withPaymentData(requireServerSecret(), due.order);
  const reading = await (isEtherfuseOrder(order) ? readEtherfuseOrder(order) : readSelfTestOrder(order, null));
  return recordChecked(db, actor, reading, due.askedAt);
}
