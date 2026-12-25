"use client";

/* Lo que ReclamarConFreighter confirmó en la red, compartido con la tarjeta del saldo.
   La tarjeta la arma el servidor. Volver a pedirla (router.refresh) puede fallar: Horizon caído, tope de lecturas o la
   persona sin conexión. En ese caso la página cambia al aviso de error y se lleva la confirmación con su hash. Por eso
   no se vuelve a leer: el navegador ya sabe cómo quedó el saldo y aquí solo cambia lo que depende de eso. */

import { createContext, useContext, useMemo, useState } from "react";
import { estadoVisible, type EstadoSaldo } from "@/lib/reclamar/logica";

const Contexto = createContext<{ confirmado: EstadoSaldo | null; confirmar: (e: EstadoSaldo) => void }>({
  confirmado: null,
  confirmar: () => {},
});

export function SaldoEnVivo({ children }: { children: React.ReactNode }) {
  const [confirmado, confirmar] = useState<EstadoSaldo | null>(null);
  const valor = useMemo(() => ({ confirmado, confirmar }), [confirmado]);
  return <Contexto value={valor}>{children}</Contexto>;
}

export const useConfirmarSaldo = () => useContext(Contexto).confirmar;

/** Una parte de la tarjeta que cambia con el estado. El servidor manda todas las versiones y aquí se elige una. */
export function SegunEstado({ servidor, vistas }: { servidor: EstadoSaldo; vistas: Record<EstadoSaldo, React.ReactNode> }) {
  return vistas[estadoVisible(servidor, useContext(Contexto).confirmado)];
}
