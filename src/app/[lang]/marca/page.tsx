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
import { idioma, metaPagina } from "@/lib/idioma-servidor";
import type { Lang } from "@/lib/i18n";

export async function generateMetadata() {
  return metaPagina("/marca", {
    en: {
      title: "Brand and mascot",
      description: "The Mongli.mou visual system: logo, colors, type, custom icons, loaders and the rules for using the monkey.",
    },
    es: {
      title: "Marca y mascota",
      description: "El sistema visual de Mongli.mou: logo, colores, tipografía, íconos propios, cargadores y las reglas de uso del mono.",
    },
  });
}

/* Textos en los dos idiomas: el español queda como estaba; el inglés dice lo mismo. */
const COLORS = [
  { n: { en: "Banana", es: "Banana" }, v: "#FFD23F", use: { en: "Primary action, focus, brand", es: "Acción principal, foco, marca" }, cls: "bg-[#ffd23f]" },
  { n: { en: "Leaf", es: "Hoja" }, v: "#4CC38A", use: { en: "Success, confirmed, live", es: "Éxito, confirmado, en vivo" }, cls: "bg-[#4cc38a]" },
  { n: { en: "Fur", es: "Pelaje" }, v: "#7A4A2A", use: { en: "Mascot and symbol", es: "Mascota e isotipo" }, cls: "bg-[#7a4a2a]" },
  { n: { en: "Skin", es: "Piel" }, v: "#F4DCC0", use: { en: "Mascot and symbol", es: "Mascota e isotipo" }, cls: "bg-[#f4dcc0]" },
  { n: { en: "Jungle night", es: "Selva noche" }, v: "#0B0E0A", use: { en: "Dark background", es: "Fondo oscuro" }, cls: "bg-[#0b0e0a] border border-line-strong" },
  { n: { en: "Paper", es: "Papel" }, v: "#FAF7EE", use: { en: "Light background", es: "Fondo claro" }, cls: "bg-[#faf7ee] border border-line-strong" },
];

const ICONS: [Record<Lang, string>, (p: { className?: string }) => React.ReactNode][] = [
  [{ en: "Banana · payments", es: "Banana · pagos" }, I.IconBanana],
  [{ en: "Bunch · payouts", es: "Racimo · dispersión" }, I.IconBunch],
  [{ en: "Monkey · brand", es: "Mono · marca" }, I.IconMonkey],
  [{ en: "Paw · verification", es: "Huella · verificación" }, I.IconPaw],
  [{ en: "Bridge · ramps", es: "Puente · rampas" }, I.IconBridge],
  [{ en: "Shield · wallets", es: "Escudo · wallets" }, I.IconShield],
  [{ en: "Verified email", es: "Correo verificado" }, I.IconMailCheck],
  [{ en: "Vine · webhooks", es: "Liana · webhooks" }, I.IconVineHook],
  [{ en: "Ledger", es: "Ledger" }, I.IconLedger],
  [{ en: "Energy · gas", es: "Energía · gas" }, I.IconEnergy],
  [{ en: "Vine · links", es: "Liana · enlaces" }, I.IconVineLink],
  [{ en: "Network", es: "Red" }, I.IconNetwork],
  [{ en: "Code", es: "Código" }, I.IconCode],
];

const MASCOT = [
  { src: "/brand/mono-saluda.webp", w: 567, h: 720, t: { en: "Waves", es: "Saluda" }, where: { en: "Welcome and CTA", es: "Bienvenida y CTA" } },
  { src: "/brand/mono-dev.webp", w: 487, h: 720, t: { en: "Codes", es: "Programa" }, where: { en: "Docs and empty states", es: "Docs y estados vacíos" } },
  { src: "/brand/mono-rampa.webp", w: 625, h: 720, t: { en: "Crosses the bridge", es: "Cruza el puente" }, where: { en: "News and ramp announcements", es: "Novedades y anuncios de rampas" } },
  { src: "/brand/mono-cohete.webp", w: 566, h: 720, t: { en: "Takes off", es: "Despega" }, where: { en: "News and launches", es: "Novedades y lanzamientos" } },
  { src: "/brand/mono-escudo.webp", w: 480, h: 720, t: { en: "Guards", es: "Cuida" }, where: { en: "Social and events (not in security)", es: "Redes y eventos (no en seguridad)" } },
  { src: "/brand/mono-dormido.webp", w: 675, h: 720, t: { en: "Sleeps", es: "Duerme" }, where: { en: "404 page", es: "Página 404" } },
];

const YES = {
  en: ["Welcomes and celebrations with no amounts", "Empty states and the 404 page", "Social, stickers and SCF events", "Loaders (the banana, not the monkey)"],
  es: ["Bienvenidas y celebraciones sin montos", "Estados vacíos y página 404", "Redes, stickers y eventos del SCF", "Cargadores (la banana, no el mono)"],
};
const NO = {
  en: ["Next to amounts, CLABE or prices", "Errors involving money", "Security, KYC and legal copy", "As a stand-in for the logo"],
  es: ["Junto a montos, CLABE o precios", "Errores con dinero", "Seguridad, KYC y textos legales", "Como sustituto del logo"],
};

const TX = {
  en: {
    eyebrow: "Brand",
    title: "Mongli: fintech discipline with a monkey's wink.",
    lead: "The name comes from mono, Spanish for monkey. The brand uses it as a signature: the symbol is always there, the mascot shows up while you wait and when something works, never next to money.",
    heroAlt: "Mongli, the mascot, waves with a banana",
    nav: { logo: "Logo", color: "Color", tipografia: "Type", iconos: "Icons", movimiento: "Loading and 3D", mascota: "Mascot" },
    logo: { eyebrow: "Logo", title: "Symbol and name, always together.", lead: "A geometric monkey face: the tuft draws an M and the smile is a banana. It reads at 16 px." },
    color: { eyebrow: "Color", title: "One accent: banana.", lead: "Leaf only for success. The rest are warm neutrals. In light mode banana is a fill, never text." },
    tipo: {
      eyebrow: "Type",
      title: "A neutral grotesque, and mono for figures.",
      sans: "Headlines and body. Weights 400 to 600.",
      mono: "Amounts, IDs, code and labels.",
      serifName: "Instrument Serif italic",
      serifSample: "your app",
      serif: "One word per screen at most.",
    },
    iconos: { eyebrow: "Custom icons", title: "Jungle for the brand, Lucide for the interface.", lead: "24 px grid, rounded stroke. One custom icon per product card." },
    mov: { eyebrow: "Loading and 3D", title: "The banana waits with you.", lead: "Banana loaders and 3D bananas in CSS. With reduced motion, everything stays still.", cargando: "Loading" },
    mascota: {
      eyebrow: "Mascot",
      title: "Mongli, the monkey.",
      lead: "Our own vinyl-toy character (generated locally with FLUX.2 and retouched). Cocoa fur, cream face, jungle-green hoodie and a banana.",
      si: "Where to use it",
      nunca: "Where never to use it",
    },
  },
  es: {
    eyebrow: "Marca",
    title: "Mongli: la disciplina de una fintech con el guiño de un mono.",
    lead: "El nombre viene de mono. La marca lo usa como firma: el isotipo siempre está, la mascota aparece en momentos de espera y de éxito, nunca junto al dinero.",
    heroAlt: "Mongli, la mascota, saluda con una banana",
    nav: { logo: "Logo", color: "Color", tipografia: "Tipografía", iconos: "Íconos", movimiento: "Carga y 3D", mascota: "Mascota" },
    logo: { eyebrow: "Logo", title: "Isotipo y nombre, siempre juntos.", lead: "Cara de mono geométrica: el mechón dibuja una M y la sonrisa es una banana. Se lee a 16 px." },
    color: { eyebrow: "Color", title: "Un solo acento: banana.", lead: "Hoja solo para éxito. El resto son neutros cálidos. En modo claro la banana es relleno, nunca texto." },
    tipo: {
      eyebrow: "Tipografía",
      title: "Grotesca neutra y mono para cifras.",
      sans: "Titulares y texto. Pesos 400 a 600.",
      mono: "Montos, IDs, código y etiquetas.",
      serifName: "Instrument Serif itálica",
      serifSample: "tu app",
      serif: "Máximo una palabra por pantalla.",
    },
    iconos: { eyebrow: "Íconos propios", title: "Selva para la marca, Lucide para la interfaz.", lead: "Retícula de 24 px, trazo redondeado. Un ícono propio por tarjeta de producto." },
    mov: { eyebrow: "Carga y 3D", title: "La banana espera contigo.", lead: "Cargadores con banana y bananas 3D en CSS. Con movimiento reducido, todo queda quieto.", cargando: "Cargando" },
    mascota: {
      eyebrow: "Mascota",
      title: "Mongli, el mono.",
      lead: "Personaje propio de vinil (generado en local con FLUX.2 y retocado). Pelaje cacao, cara crema, sudadera verde selva y banana.",
      si: "Dónde sí",
      nunca: "Dónde nunca",
    },
  },
} satisfies Record<Lang, unknown>;

export default async function MarcaPage() {
  const lang = await idioma();
  const x = TX[lang];
  return (
    <PageShell>
      <PageHero
        eyebrow={x.eyebrow}
        title={x.title}
        lead={x.lead}
        image={{ src: "/brand/mono-saluda.webp", alt: x.heroAlt, w: 567, h: 720 }}
      />

      <EnEstaPagina
        items={[
          { id: "logo", label: x.nav.logo },
          { id: "color", label: x.nav.color },
          { id: "tipografia", label: x.nav.tipografia },
          { id: "iconos", label: x.nav.iconos },
          { id: "movimiento", label: x.nav.movimiento },
          { id: "mascota", label: x.nav.mascota },
        ]}
      />

      <Section id="logo" className="pt-8 md:pt-10">
        <SectionHead eyebrow={x.logo.eyebrow} title={x.logo.title} lead={x.logo.lead} />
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
        <SectionHead eyebrow={x.color.eyebrow} title={x.color.title} lead={x.color.lead} />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 lg:gap-4">
          {COLORS.map((c) => (
            <div key={c.v} className="flex items-center gap-3 rounded-2xl border border-line bg-surface/85 p-2.5 lg:block lg:p-3">
              <div className={`size-11 shrink-0 rounded-xl lg:h-20 lg:w-auto ${c.cls}`} />
              <div className="min-w-0 lg:mt-3">
                <p className="text-sm font-medium text-ink">{c.n[lang]}</p>
                <p className="font-mono text-xs text-subtle">{c.v}</p>
                <p className="mt-0.5 text-xs text-muted">{c.use[lang]}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="tipografia" className="pt-0 md:pt-0">
        <SectionHead eyebrow={x.tipo.eyebrow} title={x.tipo.title} />
        <div className="grid gap-2.5 md:grid-cols-3 md:gap-4">
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface/85 p-4 md:block md:p-6">
            <p className="w-24 shrink-0 text-3xl font-semibold tracking-tight text-ink md:w-auto md:text-4xl">Aa</p>
            <div className="md:mt-4">
              <p className="font-medium text-ink">Instrument Sans</p>
              <p className="text-sm text-muted">{x.tipo.sans}</p>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface/85 p-4 md:block md:p-6">
            <p className="tabular w-24 shrink-0 font-mono text-2xl text-ink md:w-auto md:text-4xl">$25.12</p>
            <div className="md:mt-4">
              <p className="font-medium text-ink">Geist Mono</p>
              <p className="text-sm text-muted">{x.tipo.mono}</p>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface/85 p-4 md:block md:p-6">
            <p className="serif-accent w-24 shrink-0 text-3xl text-banana-fg md:w-auto md:text-4xl">{x.tipo.serifSample}</p>
            <div className="md:mt-4">
              <p className="font-medium text-ink">{x.tipo.serifName}</p>
              <p className="text-sm text-muted">{x.tipo.serif}</p>
            </div>
          </div>
        </div>
      </Section>

      <Section id="iconos" className="pt-0 md:pt-0">
        <SectionHead eyebrow={x.iconos.eyebrow} title={x.iconos.title} lead={x.iconos.lead} />
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-7 lg:gap-3">
          {ICONS.map(([n, Icon]) => (
            <div key={n.es} className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface/85 px-1 py-2.5 text-center sm:px-2 sm:py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-banana-soft text-banana-fg">
                <Icon className="size-6" />
              </span>
              <span className="text-xs leading-snug text-muted">{n[lang]}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="movimiento" className="pt-0 md:pt-0">
        <SectionHead eyebrow={x.mov.eyebrow} title={x.mov.title} lead={x.mov.lead} />
        <PausaFuera className="grid grid-cols-3 gap-2 sm:gap-4">
          <div className="grid place-items-center gap-3 rounded-2xl border border-line bg-surface/85 px-1 py-4 sm:p-8">
            <BananaSpinner className="size-10" />
            <span className="font-mono text-xs tracking-tight text-subtle [overflow-wrap:anywhere] sm:tracking-normal">BananaSpinner</span>
          </div>
          <div className="grid place-items-center gap-3 rounded-2xl border border-line bg-surface/85 px-1 py-4 sm:p-8">
            <BananaDots label={x.mov.cargando} />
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
          eyebrow={x.mascota.eyebrow}
          title={x.mascota.title}
          lead={x.mascota.lead}
        />
        <div className="grid gap-3 md:grid-cols-2 md:gap-4">
          <div className="rounded-2xl border border-line bg-surface/85 p-4 md:p-5">
            <p className="font-medium text-ink">{x.mascota.si}</p>
            <ul className="mt-2 grid gap-1.5 text-sm text-muted">
              {YES[lang].map((y) => (
                <li key={y} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-leaf-fg" aria-hidden /> {y}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-surface/85 p-4 md:p-5">
            <p className="font-medium text-ink">{x.mascota.nunca}</p>
            <ul className="mt-2 grid gap-1.5 text-sm text-muted">
              {NO[lang].map((y) => (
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
              <Image src={m.src} alt={`Mongli: ${m.t[lang]}`} width={m.w} height={m.h} sizes={`${Math.ceil((144 * m.w) / m.h)}px`} className="mx-auto h-24 w-auto object-contain md:h-36" />
              <figcaption className="mt-2 text-center md:mt-3 md:text-left">
                <span className="block text-sm font-medium text-ink">{m.t[lang]}</span>
                <span className="block text-xs text-muted">{m.where[lang]}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </Section>
    </PageShell>
  );
}
