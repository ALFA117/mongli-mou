"use client";

import { useLayoutEffect, useRef } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { MantenerParaConfirmar } from "@/components/micro/MantenerParaConfirmar";
import { useLang } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";

const TX = {
  es: {
    manten: "Mantén para olvidar",
    hecho: "Llave olvidada",
    ayuda: "Mantén pulsado, o mantén Espacio o Intro, durante 1.5 segundos para olvidar la llave.",
    otra: "Olvidar con confirmación",
    titulo: "¿Olvidar esta llave?",
    cuerpo: "La quitamos de este navegador y no podemos recuperarla. Si no la guardaste, tendrás que crear otra. La llave sigue siendo válida hasta que vence.",
    si: "Sí, olvidar",
    no: "Cancelar",
  },
  en: {
    manten: "Hold to forget",
    hecho: "Key forgotten",
    ayuda: "Press and hold, or hold Space or Enter, for 1.5 seconds to forget the key.",
    otra: "Forget with confirmation",
    titulo: "Forget this key?",
    cuerpo: "We remove it from this browser and can't recover it. If you didn't save it, you'll have to create another one. The key stays valid until it expires.",
    si: "Yes, forget it",
    no: "Cancel",
  },
} satisfies Record<Lang, Record<string, string>>;

/* Olvidar la llave no se puede deshacer (solo se mostró completa una vez): se confirma manteniendo el botón, o con el
   diálogo para quien no puede mantener pulsado. */
export function OlvidarLlave({ alMantener, alTerminar, alConfirmar }: {
  /** El botón se completó: borrar la llave guardada. */
  alMantener: () => void;
  /** Un momento después, con la tecla ya suelta: quitar el panel. */
  alTerminar: () => void;
  /** «Sí, olvidar» en el diálogo: todo de una vez. */
  alConfirmar: () => void;
}) {
  const tx = TX[useLang()];
  const dialogo = useRef<HTMLDialogElement>(null);
  /* Next guarda la página oculta al navegar: un diálogo modal que se quedara abierto bloquearía la página siguiente. */
  useLayoutEffect(() => {
    const d = dialogo.current;
    return () => d?.close();
  }, []);
  return (
    <div className="flex flex-col items-start sm:items-end">
      <MantenerParaConfirmar
        alConfirmar={alMantener}
        alTerminar={alTerminar}
        etiqueta={tx.manten}
        hecho={tx.hecho}
        ayuda={tx.ayuda}
        icono={<LogOut className="size-4" aria-hidden />}
      />
      <button
        type="button"
        onClick={() => dialogo.current?.showModal()}
        className="min-h-11 cursor-pointer px-2 text-xs text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
      >
        {tx.otra}
      </button>
      <dialog
        ref={dialogo}
        aria-labelledby="olvidar-titulo"
        aria-describedby="olvidar-cuerpo"
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line-strong bg-surface p-5 text-ink shadow-2 backdrop:bg-black/60"
      >
        <h3 id="olvidar-titulo" className="text-h3">
          {tx.titulo}
        </h3>
        <p id="olvidar-cuerpo" className="mt-2 text-sm text-muted">
          {tx.cuerpo}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => dialogo.current?.close()}>
            {tx.no}
          </Button>
          <Button
            variant="secondary"
            className="border-danger/40! text-danger! hover:border-danger!"
            onClick={() => {
              dialogo.current?.close();
              alConfirmar();
            }}
          >
            {tx.si}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
