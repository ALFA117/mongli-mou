import { getImageProps } from "next/image";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { Rutas } from "@/components/compacto/Rutas";

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <main id="contenido">{children}</main>
      <Footer />
    </>
  );
}

/* Encabezado de página interior: eyebrow, título, entrada y, si aplica, una ilustración del mono. */
export function PageHero({
  eyebrow,
  title,
  lead,
  image,
  aside,
  actual,
  children,
}: {
  eyebrow: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
  image?: { src: string; alt: string; w: number; h: number };
  /** En lugar de la imagen: algo vivo a la derecha (en celular va arriba), como el mono 3D. */
  aside?: React.ReactNode;
  /** Nombre del último tramo de la ruta, cuando la URL no lo dice (p. ej. un id). */
  actual?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="mx-auto grid max-w-6xl items-center gap-6 px-5 pb-6 pt-6 sm:px-6 md:pt-10 lg:grid-cols-[1.3fr_0.7fr]">
      <div className="min-w-0">
        <Rutas actual={actual} />
        <p className="text-eyebrow mb-3 flex items-center gap-2.5 text-subtle">
          <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
          {eyebrow}
        </p>
        <h1 className="text-h2 max-w-3xl text-ink md:text-[2.9rem]">{title}</h1>
        {lead && <p className="text-lead mt-3 max-w-2xl">{lead}</p>}
        {children && <div className="mt-5">{children}</div>}
      </div>
      {aside ?? (image && <Mono image={image} />)}
    </header>
  );
}

/* El mono solo se ve desde lg: en celular el <picture> elige un GIF vacío de 1×1 (no baja nada) y en
   escritorio pide la imagen con prioridad alta al ancho real dibujado (w-40 = 160 px, xl:w-48 = 192 px). */
const VACIO = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
function Mono({ image }: { image: { src: string; alt: string; w: number; h: number } }) {
  const { props } = getImageProps({
    src: image.src,
    alt: image.alt,
    width: image.w,
    height: image.h,
    sizes: "(min-width: 1280px) 192px, 160px",
    loading: "eager",
    fetchPriority: "high",
  });
  return (
    <div className="relative mx-auto hidden w-40 lg:block xl:w-48">
      <div aria-hidden className="absolute inset-x-6 bottom-1 h-8 rounded-[50%] bg-black/30 blur-xl" />
      <picture>
        <source media="(max-width: 1023px)" srcSet={VACIO} />
        <img {...props} alt={image.alt} className="relative h-auto w-full" />
      </picture>
    </div>
  );
}
