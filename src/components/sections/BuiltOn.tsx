import { Reveal } from "@/components/ui/Reveal";
import type { Lang } from "@/lib/i18n";

/* Barra estática "Construido sobre": tecnologías y estándares abiertos (texto, sin logos de terceros). */
const ITEMS = ["Stellar", "Soroban", "SEP-10 · 12 · 24 · 38", "Passkeys (WebAuthn)", "SPEI", "CoDi", "USDC"];
const TITULO: Record<Lang, string> = { en: "Built on", es: "Construido sobre" };

export function BuiltOn({ lang }: { lang: Lang }) {
  return (
    <section aria-label={TITULO[lang]} className="border-y border-line bg-surface/40 backdrop-blur-sm">
      <Reveal className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-4 sm:px-6 md:flex-row md:items-center md:gap-8">
        <p className="text-eyebrow shrink-0 text-subtle">{TITULO[lang]}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 md:gap-x-7">
          {ITEMS.map((i) => (
            <li key={i} className="font-mono text-[13px] text-muted md:text-sm">
              {i}
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
