import type { Metadata } from "next";
import Image from "next/image";
import { Check, X } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { Logo, MonkeyMark } from "@/components/brand/Logo";
import { BananaDots, BananaSpinner } from "@/components/brand/BananaLoader";
import { PausaFuera } from "@/components/ui/PausaFuera";
import { Banana3D } from "@/components/brand/BananaArt";
import * as I from "@/components/brand/icons";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";

export const metadata: Metadata = {
  title: "Marca y mascota",
  description: "El sistema visual de Mongli.mou: logo, colores, tipografía, íconos propios, cargadores y las reglas de uso del mono.",
  alternates: { canonical: "/marca" },
};

const COLORS = [
  { n: "Banana", v: "#FFD23F", use: "Acción principal, foco, marca", cls: "bg-[#ffd23f]" },
  { n: "Hoja", v: "#4CC38A", use: "Éxito, confirmado, en vivo", cls: "bg-[#4cc38a]" },
  { n: "Pelaje", v: "#7A4A2A", use: "Mascota e isotipo", cls: "bg-[#7a4a2a]" },
  { n: "Piel", v: "#F4DCC0", use: "Mascota e isotipo", cls: "bg-[#f4dcc0]" },
  { n: "Selva noche", v: "#0B0E0A", use: "Fondo oscuro", cls: "bg-[#0b0e0a] border border-line-strong" },
  { n: "Papel", v: "#FAF7EE", use: "Fondo claro", cls: "bg-[#faf7ee] border border-line-strong" },
];

const ICONS: [string, (p: { className?: string }) => React.ReactNode][] = [
  ["Banana · pagos", I.IconBanana],
  ["Racimo · dispersión", I.IconBunch],
  ["Mono · marca", I.IconMonkey],
  ["Huella · verificación", I.IconPaw],
  ["Puente · rampas", I.IconBridge],
  ["Escudo · wallets", I.IconShield],
  ["Correo verificado", I.IconMailCheck],
  ["Liana · webhooks", I.IconVineHook],
  ["Ledger", I.IconLedger],
  ["Energía · gas", I.IconEnergy],
  ["Liana · enlaces", I.IconVineLink],
  ["Red", I.IconNetwork],
  ["Código", I.IconCode],
];

const MASCOT = [
  { src: "/brand/mono-saluda.webp", w: 567, h: 720, t: "Saluda", where: "Bienvenida y CTA" },
  { src: "/brand/mono-dev.webp", w: 487, h: 720, t: "Programa", where: "Docs y estados vacíos" },
  { src: "/brand/mono-rampa.webp", w: 625, h: 720, t: "Cruza el puente", where: "Novedades y anuncios de rampas" },
  { src: "/brand/mono-cohete.webp", w: 566, h: 720, t: "Despega", where: "Novedades y lanzamientos" },
  { src: "/brand/mono-escudo.webp", w: 480, h: 720, t: "Cuida", where: "Redes y eventos (no en seguridad)" },
  { src: "/brand/mono-dormido.webp", w: 675, h: 720, t: "Duerme", where: "Página 404" },
];

const YES = ["Bienvenidas y celebraciones sin montos", "Estados vacíos y página 404", "Redes, stickers y eventos del SCF", "Cargadores (la banana, no el mono)"];
const NO = ["Junto a montos, CLABE o precios", "Errores con dinero", "Seguridad, KYC y textos legales", "Como sustituto del logo"];

export default function MarcaPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Marca"
        title="Mongli: la disciplina de una fintech con el guiño de un mono."
        lead="El nombre viene de mono. La marca lo usa como firma: el isotipo siempre está, la mascota aparece en momentos de espera y de éxito, nunca junto al dinero."
        image={{ src: "/brand/mono-saluda.webp", alt: "Mongli, la mascota, saluda con una banana", w: 567, h: 720 }}
      />

      <EnEstaPagina
        items={[
          { id: "logo", label: "Logo" },
          { id: "color", label: "Color" },
          { id: "tipografia", label: "Tipografía" },
          { id: "iconos", label: "Íconos" },
          { id: "movimiento", label: "Carga y 3D" },
          { id: "mascota", label: "Mascota" },
        ]}
      />

      <Section id="logo" className="pt-8 md:pt-10">
        <SectionHead eyebrow="Logo" title="Isotipo y nombre, siempre juntos." lead="Cara de mono geométrica: el mechón dibuja una M y la sonrisa es una banana. Se lee a 16 px." />
        <div className="grid gap-3 md:grid-cols-[1.2fr_1fr] md:gap-4">
          <div className="grid place-items-center rounded-2xl border border-line bg-surface/85 p-7 md:p-10">
            <div className="origin-center scale-150">
              <Logo />
            </div>
          </div>
          <div className="flex items-end justify-around gap-4 rounded-2xl border border-line bg-surface/85 p-5 md:p-8">
            {[
              ["size-4", "16"],
              ["size-8", "32"],
              ["size-14", "56"],
              ["size-24", "96"],
            ].map(([c, l]) => (
              <div key={l} className="grid justify-items-center gap-2">
                <MonkeyMark className={c} />
                <span className="font-mono text-xs text-subtle">{l} px</span>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section id="color" className="pt-0 md:pt-0">
        <SectionHead eyebrow="Color" title="Un solo acento: banana." lead="Hoja solo para éxito. El resto son neutros cálidos. En modo claro la banana es relleno, nunca texto." />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 lg:gap-4">
          {COLORS.map((c) => (
            <div key={c.n} className="flex items-center gap-3 rounded-2xl border border-line bg-surface/85 p-2.5 lg:block lg:p-3">
              <div className={`size-11 shrink-0 rounded-xl lg:h-20 lg:w-auto ${c.cls}`} />
              <div className="min-w-0 lg:mt-3">
                <p className="text-sm font-medium text-ink">{c.n}</p>
                <p className="font-mono text-xs text-subtle">{c.v}</p>
                <p className="mt-0.5 text-xs text-muted">{c.use}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="tipografia" className="pt-0 md:pt-0">
        <SectionHead eyebrow="Tipografía" title="Grotesca neutra y mono para cifras." />
        <div className="grid gap-2.5 md:grid-cols-3 md:gap-4">
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface/85 p-4 md:block md:p-6">
            <p className="w-24 shrink-0 text-3xl font-semibold tracking-tight text-ink md:w-auto md:text-4xl">Aa</p>
            <div className="md:mt-4">
              <p className="font-medium text-ink">Instrument Sans</p>
              <p className="text-sm text-muted">Titulares y texto. Pesos 400 a 600.</p>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface/85 p-4 md:block md:p-6">
            <p className="tabular w-24 shrink-0 font-mono text-2xl text-ink md:w-auto md:text-4xl">$25.12</p>
            <div className="md:mt-4">
              <p className="font-medium text-ink">Geist Mono</p>
              <p className="text-sm text-muted">Montos, IDs, código y etiquetas.</p>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface/85 p-4 md:block md:p-6">
            <p className="serif-accent w-24 shrink-0 text-3xl text-banana-fg md:w-auto md:text-4xl">tu app</p>
            <div className="md:mt-4">
              <p className="font-medium text-ink">Instrument Serif itálica</p>
              <p className="text-sm text-muted">Máximo una palabra por pantalla.</p>
            </div>
          </div>
        </div>
      </Section>

      <Section id="iconos" className="pt-0 md:pt-0">
        <SectionHead eyebrow="Íconos propios" title="Selva para la marca, Lucide para la interfaz." lead="Retícula de 24 px, trazo redondeado. Un ícono propio por tarjeta de producto." />
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-7 lg:gap-3">
          {ICONS.map(([n, Icon]) => (
            <div key={n} className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface/85 px-1 py-2.5 text-center sm:px-2 sm:py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-banana-soft text-banana-fg">
                <Icon className="size-6" />
              </span>
              <span className="text-xs leading-snug text-muted">{n}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="movimiento" className="pt-0 md:pt-0">
        <SectionHead eyebrow="Carga y 3D" title="La banana espera contigo." lead="Cargadores con banana y bananas 3D en CSS. Con movimiento reducido, todo queda quieto." />
        <PausaFuera className="grid grid-cols-3 gap-2 sm:gap-4">
          <div className="grid place-items-center gap-3 rounded-2xl border border-line bg-surface/85 px-1 py-4 sm:p-8">
            <BananaSpinner className="size-10" />
            <span className="font-mono text-xs tracking-tight text-subtle [overflow-wrap:anywhere] sm:tracking-normal">BananaSpinner</span>
          </div>
          <div className="grid place-items-center gap-3 rounded-2xl border border-line bg-surface/85 px-1 py-4 sm:p-8">
            <BananaDots label="Cargando" />
            <span className="font-mono text-xs tracking-tight text-subtle [overflow-wrap:anywhere] sm:tracking-normal">BananaDots</span>
          </div>
          <div className="grid place-items-center gap-3 rounded-2xl border border-line bg-surface/85 px-1 py-4 sm:p-8">
            <Banana3D id="marca-3d" size={56} spin={10} />
            <span className="font-mono text-xs tracking-tight text-subtle [overflow-wrap:anywhere] sm:tracking-normal">Banana3D</span>
          </div>
        </PausaFuera>
      </Section>

      <Section id="mascota" className="pb-20 pt-0 md:pb-24 md:pt-0">
        <SectionHead
          eyebrow="Mascota"
          title="Mongli, el mono."
          lead="Personaje propio de vinil (generado en local con FLUX.2 y retocado). Pelaje cacao, cara crema, sudadera verde selva y banana."
        />
        <div className="grid gap-3 md:grid-cols-2 md:gap-4">
          <div className="rounded-2xl border border-line bg-surface/85 p-4 md:p-5">
            <p className="font-medium text-ink">Dónde sí</p>
            <ul className="mt-2 grid gap-1.5 text-sm text-muted">
              {YES.map((y) => (
                <li key={y} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-leaf-fg" aria-hidden /> {y}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-surface/85 p-4 md:p-5">
            <p className="font-medium text-ink">Dónde nunca</p>
            <ul className="mt-2 grid gap-1.5 text-sm text-muted">
              {NO.map((y) => (
                <li key={y} className="flex gap-2">
                  <X className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden /> {y}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 md:grid-cols-6 md:gap-4">
          {MASCOT.map((m) => (
            <figure key={m.src} className="rounded-2xl border border-line bg-surface/85 p-2.5 md:p-4">
              {/* sizes: el ancho real dibujado en escritorio (alto h-36 = 144 px × aspecto); en celular se dibuja más chico */}
              <Image src={m.src} alt={`Mongli: ${m.t}`} width={m.w} height={m.h} sizes={`${Math.ceil((144 * m.w) / m.h)}px`} className="mx-auto h-24 w-auto object-contain md:h-36" />
              <figcaption className="mt-2 text-center md:mt-3 md:text-left">
                <span className="block text-sm font-medium text-ink">{m.t}</span>
                <span className="block text-xs text-muted">{m.where}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </Section>
    </PageShell>
  );
}
