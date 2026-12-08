"use client";

import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui/primitives";
import { useLang } from "@/components/i18n/Idioma";
import { ruta } from "@/lib/i18n";

/* Texto del aviso de saldo reclamable no encontrado (ver app/[lang]/reclamar/[id]/not-found.tsx). */

const TX = {
  en: {
    eyebrow: "Claimable balance · testnet",
    h1: "We couldn't find that test balance",
    lead1:
      "The link doesn't match any claimable balance created by Mongli.mou on Stellar testnet. Check that you copied all of it: it looks like",
    lead2: "followed by 64 characters.",
    reinicio:
      "If the balance is old, testnet may have been reset: every reset wipes test accounts and balances. None of this has real value.",
    como: "How claimable balances work",
    inicio: "Go to home",
  },
  es: {
    eyebrow: "Saldo reclamable · testnet",
    h1: "No encontramos ese saldo de prueba",
    lead1:
      "El enlace no corresponde a ningún saldo reclamable creado por Mongli.mou en la testnet de Stellar. Revisa que lo copiaste completo: tiene la forma",
    lead2: "seguida de 64 caracteres.",
    reinicio:
      "Si el saldo es de hace tiempo, puede que la testnet se haya reiniciado: cada reinicio borra cuentas y saldos de prueba. Nada de esto tiene valor real.",
    como: "Cómo funcionan los saldos reclamables",
    inicio: "Ir al inicio",
  },
};

export function AvisoSaldo() {
  const lang = useLang();
  const x = TX[lang];
  return (
    <section className="mx-auto max-w-3xl px-5 py-20 sm:px-6 md:py-28">
      <div
        role="alert"
        className="rounded-2xl border border-line bg-surface p-6 sm:p-8"
      >
        <SearchX className="size-8 text-muted" aria-hidden />
        <p className="text-eyebrow mt-6 text-subtle">{x.eyebrow}</p>
        <h1 className="text-h2 mt-3 text-ink">{x.h1}</h1>
        <p className="text-lead mt-4 max-w-xl">
          {x.lead1}{" "}
          <span className="break-all font-mono text-[0.9em] text-ink">
            clm_
          </span>{" "}
          {x.lead2}
        </p>
        <p className="mt-4 max-w-xl text-[15px] text-muted">{x.reinicio}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href={ruta(lang, "/desarrolladores#pagos-testnet-guia")}>
            {x.como}
          </ButtonLink>
          <ButtonLink href={ruta(lang, "/")} variant="secondary">
            {x.inicio}
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
