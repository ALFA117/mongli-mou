"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { Detalle } from "@/components/compacto/Detalle";
import { useLang, useRuta } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";
import { REPO_URL } from "@/lib/site";

type Texto = Record<Lang, string>;
/* Una novedad en los dos idiomas. id fijo (clave de React, igual en los dos). href: ruta pública en inglés
   (se pasa por ruta() según el idioma) o un enlace externo. Más reciente primero. */
export type Entrada = { id: string; date: Texto; tag: Texto; t: Texto; d: Texto; href: string };

export const CHANGELOG: Entrada[] = [
  {
    id: "instaward-aprobado",
    date: { en: "Dec 14, 2026", es: "14 dic 2026" },
    tag: { en: "Funding", es: "Financiamiento" },
    t: { en: "Instaward approved", es: "Instaward aprobado" },
    d: {
      en: "The Stellar Development Foundation approved a USD 5,000 Instaward, paid in XLM, for a 30-day sprint on testnet: Etherfuse sandbox on-ramp, an SDK passkey and fee-sponsor module, and on-chain reconciliation.",
      es: "La Stellar Development Foundation aprobó un Instaward de USD 5,000, pagado en XLM, para un sprint de 30 días en testnet: rampa con el sandbox de Etherfuse, módulo de passkey y patrocinio en el SDK, y conciliación en la cadena.",
    },
    href: "/hoja-de-ruta",
  },
  {
    id: "ingles-por-omision",
    date: { en: "Dec 8, 2026", es: "8 dic 2026" },
    tag: { en: "Site", es: "Sitio" },
    t: { en: "English by default", es: "Sitio en inglés por omisión" },
    d: {
      en: "The site now opens in English, and Spanish lives under /es: the same pages, sections and notices in both languages.",
      es: "El sitio ahora abre en inglés y el español vive bajo /es: las mismas páginas, secciones y avisos en los dos idiomas.",
    },
    href: "/",
  },
  {
    id: "repo-publico",
    date: { en: "Dec 7, 2026", es: "7 dic 2026" },
    tag: { en: "Code", es: "Código" },
    t: { en: "Public repo on GitHub", es: "Repo público en GitHub" },
    d: {
      en: "The code for the site, the API and the SDK is open at github.com/ALFA117/mongli-mou under Apache-2.0, with CI on every push to main.",
      es: "El código del sitio, la API y el SDK está abierto en github.com/ALFA117/mongli-mou con licencia Apache-2.0 y CI en cada push a main.",
    },
    href: REPO_URL ?? "/desarrolladores",
  },
  {
    id: "evidencia-respaldo",
    date: { en: "Dec 7, 2026", es: "7 dic 2026" },
    tag: { en: "Testnet", es: "Testnet" },
    t: { en: "Evidence with a backup of 51 hashes", es: "Evidencia con respaldo de 51 hashes" },
    d: {
      en: "/evidencia lists every real transaction the server sends on Stellar testnet. A backup in the repo keeps the 51 hashes as of December 7: 23 from the ramp, 14 payments and 14 claimable balances.",
      es: "/evidencia lista cada transacción real que manda el servidor en la testnet de Stellar. Un respaldo en el repo guarda los 51 hashes al 7 de diciembre: 23 de la rampa, 14 pagos y 14 saldos reclamables.",
    },
    href: "/evidencia",
  },
  {
    id: "pagos-reclamables",
    date: { en: "Dec 5, 2026", es: "5 dic 2026" },
    tag: { en: "Testnet", es: "Testnet" },
    t: { en: "Real payments and claimable balances on testnet", es: "Pagos y saldos reclamables reales en testnet" },
    d: {
      en: "POST /api/v1/payments and /claims send real XLM and USDC on Stellar testnet, with Idempotency-Key, caps per payment, per app and per IP, and mainnet rejected.",
      es: "POST /api/v1/payments y /claims mandan XLM y USDC reales en la testnet de Stellar, con Idempotency-Key, topes por pago, por app y por IP, y mainnet rechazado.",
    },
    href: "/desarrolladores#pagos-testnet-guia",
  },
  {
    id: "sdk",
    date: { en: "Dec 5, 2026", es: "5 dic 2026" },
    tag: { en: "SDK", es: "SDK" },
    t: { en: "TypeScript SDK @mongli-mou/sdk 0.1.0", es: "SDK de TypeScript @mongli-mou/sdk 0.1.0" },
    d: {
      en: "A typed client for the whole API, with automatic Idempotency-Key, retries only when they are safe and webhook verification. It lives in the repo (packages/mongli-js); it is not published on npm yet.",
      es: "Cliente tipado de toda la API, con Idempotency-Key automática, reintentos solo cuando son seguros y verificación de webhooks. Está en el repo (packages/mongli-js); todavía no se publica en npm.",
    },
    href: "/desarrolladores/sdk",
  },
  {
    id: "deposito-real",
    date: { en: "Dec 5, 2026", es: "5 dic 2026" },
    tag: { en: "Testnet", es: "Testnet" },
    t: { en: "Deposits that really settle on testnet", es: "Depósito con liquidación real en testnet" },
    d: {
      en: "When you simulate the SPEI, the server sends a real payment on Stellar testnet (test USDC if your wallet has a trustline and the testnet DEX has liquidity; otherwise test XLM) with memo mongli:<order>. Every payment is public on /evidencia. SPEI and the pesos are still simulated.",
      es: "Al simular el SPEI, el servidor manda un pago real en la testnet de Stellar (USDC de prueba si tu wallet tiene trustline y hay liquidez en el DEX de testnet; si no, XLM de prueba) con memo mongli:<orden>. Cada pago queda público en /evidencia. El SPEI y los pesos siguen simulados.",
    },
    href: "/evidencia",
  },
  {
    id: "recorrido",
    date: { en: "Dec 5, 2026", es: "5 dic 2026" },
    tag: { en: "Brand", es: "Marca" },
    t: { en: "New cinematic tour", es: "Recorrido cinematográfico nuevo" },
    d: {
      en: "A walk through the jungle that moves as you scroll: scenes with depth, what works today in each product and a 3D Mongli at the end.",
      es: "Un paseo por la selva que avanza con el scroll: escenas con profundidad, qué funciona hoy en cada producto y Mongli en 3D al final.",
    },
    href: "/recorrido",
  },
  {
    id: "wallets-passkey",
    date: { en: "Dec 5, 2026", es: "5 dic 2026" },
    tag: { en: "Testnet", es: "Testnet" },
    t: { en: "Passkey wallets", es: "Wallets con passkey" },
    d: {
      en: "Create a smart account with your fingerprint or face, fund it with test XLM and sign a payment on Stellar testnet.",
      es: "Crea una smart account con tu huella o rostro, fondéala con XLM de prueba y firma un pago en la testnet de Stellar.",
    },
    href: "/wallets",
  },
  {
    id: "llaves-webhooks",
    date: { en: "Dec 5, 2026", es: "5 dic 2026" },
    tag: { en: "API", es: "API" },
    t: { en: "Test keys and signed webhooks", es: "Llaves de prueba y webhooks firmados" },
    d: {
      en: "Create sk_test and pk_test in one click and send your server a sample event signed with Standard Webhooks.",
      es: "Crea sk_test y pk_test en un clic y manda a tu servidor un evento de ejemplo firmado con Standard Webhooks.",
    },
    href: "/consola",
  },
  {
    id: "retiro",
    date: { en: "Dec 5, 2026", es: "5 dic 2026" },
    tag: { en: "Ramps", es: "Rampas" },
    t: { en: "Withdrawals to pesos, with a real quote", es: "Retiro a pesos, con cotización real" },
    d: {
      en: "USDC or XLM to pesos with a live price and a validated CLABE. The transfer, the SPEI and the settlement are simulated.",
      es: "USDC o XLM a pesos con precio en vivo y CLABE validada. El envío, el SPEI y la liquidación están simulados.",
    },
    href: "/rampas#retirar",
  },
  {
    id: "verificacion",
    date: { en: "Dec 4, 2026", es: "4 dic 2026" },
    tag: { en: "API", es: "API" },
    t: { en: "Public verification", es: "Verificación pública" },
    d: {
      en: "CLABE, RFC, CURP, email and Stellar addresses, with per-IP limits and an OpenAPI spec.",
      es: "CLABE, RFC, CURP, correo y direcciones de Stellar, con límites por IP y especificación OpenAPI.",
    },
    href: "/desarrolladores",
  },
  {
    id: "wallets-testnet",
    date: { en: "Dec 4, 2026", es: "4 dic 2026" },
    tag: { en: "Testnet", es: "Testnet" },
    t: { en: "Real wallets on testnet", es: "Wallets reales en testnet" },
    d: {
      en: "Create an account with Friendbot and send a signed payment from your browser.",
      es: "Crea una cuenta con Friendbot y envía un pago firmado desde tu navegador.",
    },
    href: "/estado#testnet",
  },
  {
    id: "cotizacion",
    date: { en: "Dec 4, 2026", es: "4 dic 2026" },
    tag: { en: "Ramps", es: "Rampas" },
    t: { en: "Quotes with live data", es: "Cotización con datos en vivo" },
    d: {
      en: "Public exchange rate and the Stellar DEX price, with a fee breakdown.",
      es: "Tipo de cambio público y precio del DEX de Stellar, con desglose de comisiones.",
    },
    href: "/rampas",
  },
];

/* Atajos a páginas interiores: toda la tarjeta es el enlace. */
const ATAJOS: { href: string; eyebrow: Texto; t: Texto; d: Record<Lang, React.ReactNode> }[] = [
  {
    href: "/precios",
    eyebrow: { en: "Pricing", es: "Precios" },
    t: { en: "Public and in pesos.", es: "Públicos y en pesos." },
    d: {
      en: (
        <>
          Free sandbox. Proposed: ramps at <span className="tabular font-mono text-ink">0.50 %</span> plus the provider&apos;s cost; nothing is charged
          in the beta.
        </>
      ),
      es: (
        <>
          Sandbox gratis. Propuesta: rampas al <span className="tabular font-mono text-ink">0.50 %</span> más el costo del proveedor; nada se cobra
          en la beta.
        </>
      ),
    },
  },
  {
    href: "/comparativa",
    eyebrow: { en: "Comparison", es: "Comparativa" },
    t: { en: "And compared with what already exists?", es: "¿Y frente a lo que ya existe?" },
    d: {
      en: "What other Stellar tools cover today and the gap we aim to fill (what works now and what's planned), with sources.",
      es: "Qué cubren hoy otras herramientas de Stellar y el hueco que queremos llenar (lo que ya funciona y lo planeado), con fuentes.",
    },
  },
];

const TEXTOS = {
  en: { eyebrow: "What's new", title: "Every week, something actually works.", mas: (n: number) => `Show ${n} more updates`, ruta: "See the full roadmap" },
  es: { eyebrow: "Lo nuevo", title: "Cada semana, algo funciona de verdad.", mas: (n: number) => `Ver ${n} novedades más`, ruta: "Ver la hoja de ruta completa" },
} satisfies Record<Lang, unknown>;

function Fila({ c }: { c: Entrada }) {
  const lang = useLang();
  const r = useRuta();
  const externo = /^https?:\/\//.test(c.href);
  const clase = "group grid gap-1 border-t border-line py-4 sm:grid-cols-[7rem_1fr_auto] sm:gap-6";
  const cuerpo = (
    <>
      <span className="font-mono text-xs text-subtle sm:pt-1">{c.date[lang]}</span>
      <span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-ink">{c.t[lang]}</span>
          <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[12px] text-subtle">{c.tag[lang]}</span>
        </span>
        <span className="mt-1 block text-sm text-muted sm:text-[15px]">{c.d[lang]}</span>
      </span>
      <ArrowRight className="hidden size-4 self-center text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink sm:block" aria-hidden />
    </>
  );
  return externo ? (
    <a href={c.href} target="_blank" rel="noreferrer" className={clase}>
      {cuerpo}
    </a>
  ) : (
    <Link href={r(c.href)} className={clase}>
      {cuerpo}
    </Link>
  );
}

/* resumen: en la portada se ven las 2 novedades más recientes y el resto queda plegado; en /hoja-de-ruta se
   ven todas. Regla: una novedad con algo simulado nunca va plegada (el aviso siempre a la vista). Se decide
   con el texto en español para que los dos idiomas muestren exactamente las mismas filas. */
const SIMULADO = /simulad/i;
/* enHojaDeRuta: en /hoja-de-ruta no se pone «Ver la hoja de ruta completa» (llevaría a la misma página). */
export function Latest({ resumen = false, enHojaDeRuta = false }: { resumen?: boolean; enHojaDeRuta?: boolean }) {
  const lang = useLang();
  const x = TEXTOS[lang];
  const r = useRuta();
  const aLaVista = (c: Entrada, i: number) => !resumen || i < 2 || SIMULADO.test(`${c.t.es} ${c.d.es}`);
  const visibles = CHANGELOG.filter(aLaVista);
  const resto = CHANGELOG.filter((c, i) => !aLaVista(c, i));
  return (
    <Section id="novedades">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <div>
          <SectionHead eyebrow={x.eyebrow} title={x.title} />
          <StaggerGroup className="grid">
            {visibles.map((c) => (
              <StaggerItem key={c.id}>
                <Fila c={c} />
              </StaggerItem>
            ))}
          </StaggerGroup>
          {resto.length > 0 && (
            <Detalle resumen={x.mas(resto.length)} className="border-t border-line pt-1">
              <div className="grid">
                {resto.map((c, i) => (
                  <div key={c.id} className={i === 0 ? "[&>a]:border-t-0" : undefined}>
                    <Fila c={c} />
                  </div>
                ))}
              </div>
            </Detalle>
          )}
          {!enHojaDeRuta && (
            <Link href={r("/hoja-de-ruta")} className="group mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
              {x.ruta}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          )}
        </div>

        <StaggerGroup className="grid content-start gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1 lg:pt-20">
          {ATAJOS.map((a) => (
            <StaggerItem key={a.href} className="min-w-0">
              <Link
                href={r(a.href)}
                className="group flex h-full flex-col rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur-md transition-colors hover:border-line-strong sm:p-6"
              >
                <span className="text-eyebrow text-subtle">{a.eyebrow[lang]}</span>
                <span className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-h3 text-ink">{a.t[lang]}</span>
                  <ArrowRight className="size-4 shrink-0 text-banana-fg transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                <span className="mt-1.5 text-sm text-muted sm:text-[15px]">{a.d[lang]}</span>
              </Link>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </div>
    </Section>
  );
}
