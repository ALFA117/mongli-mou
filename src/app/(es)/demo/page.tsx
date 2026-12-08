import { permanentRedirect } from "next/navigation";

/* La consola simulada vieja (datos de ejemplo) se reemplazó por /consola, que crea llaves de prueba
   reales y manda webhooks firmados. Los enlaces viejos a /demo llegan ahí con un 308. */
export default function DemoPage() {
  permanentRedirect("/consola");
}
