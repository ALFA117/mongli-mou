/* Datos del recorrido: escenas (paradas del camino), sus tarjetas, títulos, Mongli y la cadena de imágenes.
   Cada escena mide lo mismo en el scroll (--cine-L; la portada --cine-L0): los tiempos van en u ∈ [0, 1)
   dentro de la escena (ver RITMO en camara.ts), no dependen del número de tarjetas.

   Imagen (v3 «selva continua»): UNA cadena de cuadros encajados en public/cine/v3, hecha con
   arte/cine3/cadena.py. Cada cuadro es el centro del anterior ampliado CADENA.z veces y redibujado, así
   la cámara se mete en la selva sin cortes: el motor dibuja el cuadro actual y, dentro de su centro, el
   siguiente. Cada escena tiene su PARADA (el cuadro donde su lugar se ve encuadrado).
     h  c{NN}-s2-h.webp  2048×1152  · profundidad c{NN}-s2-h-prof.webp 1024×576
     v  c{NN}-s2-v.webp  1152×2048  · profundidad c{NN}-s2-v-prof.webp 576×1024
   La profundidad es WebP sin pérdida en gris (blanco = cerca); el motor la sube en un solo canal.
   La revisión va en el nombre (-s2-): nunca se sobrescriben (caché inmutable, next.config.ts); una
   cadena nueva sube a -s3-.
   Mongli: import estático (URL con hash y caché inmutable automáticos). */

import monoSaluda from "../../../public/brand/mono-saluda.webp";
import monoCohete from "../../../public/brand/mono-cohete.webp";
import monoDev from "../../../public/brand/mono-dev.webp";
import type { Lang } from "@/lib/i18n";

export type Pos = "izq" | "der" | "centro";
/** Texto de una tarjeta en un idioma. */
export type CardTexto = { kicker: string; titulo: string; texto: string };
export type Card = { pos: Pos } & Record<Lang, CardTexto>;

/** Punto en la pantalla "en reposo" (cámara al inicio de la escena): 0–1, y hacia abajo. */
export type Pt = [number, number];
/** Lugar del título grande: centro, ancho máximo (fracción del ancho) y alto máximo (fracción del alto). */
export type LugarRotulo = { x: number; y: number; w: number; h: number; /** profundidad propia de esta orientación */ d?: number };
/** Título grande que pasa por detrás de lo cercano: vive en un plano a profundidad `d` (0 = lejos, 1 = cerca). */
export type Rotulo = {
  /** La palabra que se dibuja (la leen el controlador y capas.ts). Se fija con usarIdioma() antes de iniciar. */
  palabra: string;
  /** La palabra en cada idioma (máx. MAX_LETRAS letras con animación propia). */
  palabras: Record<Lang, string>;
  d: number;
  h: LugarRotulo;
  v: LugarRotulo;
  /** Pantalla apaisada baja (celular girado): más chico y arriba, en la franja libre sobre la tarjeta. */
  b: LugarRotulo;
};
/** Lugar de Mongli: centro y alto (fracción del alto de pantalla). Con `vuelo`, curva de Bézier cúbica. */
export type LugarMongli = {
  c: Pt;
  alto: number;
  vuelo?: [Pt, Pt, Pt, Pt];
  /** profundidad propia de esta orientación */
  d?: number;
  /** siempre delante de lo que se vea (la profundidad sigue moviendo su paralaje): p. ej. sentado en una
      liana que está más cerca que él */
  frente?: boolean;
};
/** Mongli de plastilina compuesto en la escena (solo en escenas que no hablan de dinero ni llaves). */
export type Mongli = {
  src: string;
  /** Aspecto ancho/alto del PNG. */
  asp: number;
  d: number;
  h: LugarMongli;
  v: LugarMongli;
  /** Pantalla apaisada baja (si falta, la horizontal). */
  b?: LugarMongli;
  /** Aparece entre [0] y [1] y se va entre [2] y [3], en u de la escena (0–1). Se va antes de que
      empiece la disolvencia hacia la escena siguiente (u 0.865). En la portada la entrada es por
      tiempo (intro) y solo cuenta la salida. Con `vuelo`, la curva se recorre entre [0] y [3]. */
  ventana: [number, number, number, number];
  /** Llega desde el fondo (k al entrar) y/o se va al fondo (k al salir); 1 = sin cambio. */
  fondo?: [number, number];
  /** Fuerza de la sombra de contacto (0 = sin sombra, p. ej. volando). */
  sombra: number;
  /** Tinte para que la luz de la plastilina case con la escena. */
  tinte: [number, number, number];
  espejo?: boolean;
};
export type Scene = {
  id: string;
  alt: Record<Lang, string>;
  /** Dirección de la deriva leve de la cámara (se multiplica por un margen seguro). */
  deriva: [number, number];
  tarjetas: Card[];
  rotulo: Rotulo;
  mongli?: Mongli;
  /** Fuente de luz más brillante (coordenadas de la IMAGEN, 0–1) para el destello del paso de cámara. */
  luz: { h: Pt; v: Pt };
};

/** Nivel de imagen: banda horizontal (escritorio) o vertical (celular) de la cadena. */
export type Nivel = "h2560" | "v1456";
export const NIVELES: readonly Nivel[] = ["h2560", "v1456"];

/** Cadena de cuadros encajados: carpeta, revisión, número de cuadros y factor de zoom entre cuadros. */
export const CADENA = { dir: "/cine/v3", rev: "s2", n: 15, z: 2 } as const;
/** Cuadro de la cadena en que cada escena está en su parada (portada, lianas, verifica, puente, red, API, cuadra). */
export const PARADA: readonly number[] = [0, 2, 5, 6, 8, 10, 12];
export type Banda = "h" | "v";
export const bandaDe = (n: Nivel): Banda => (n === "h2560" ? "h" : "v");
const dd = (i: number) => (i < 10 ? `0${i}` : `${i}`);
export const urlCuadro = (i: number, b: Banda) => `${CADENA.dir}/c${dd(i)}-${CADENA.rev}-${b}.webp`;
export const urlCuadroProf = (i: number, b: Banda) => `${CADENA.dir}/c${dd(i)}-${CADENA.rev}-${b}-prof.webp`;
/** Clave del cuadro i en una banda (la usan el controlador y el motor). */
export const claveCuadro = (i: number, b: Banda) => `c${dd(i)}-${b}`;

/** Imagen fija de la escena (respaldo sin WebGL y portada en el HTML): el cuadro de su parada. */
export const urlImg = (id: string, n: Nivel) => {
  const j = Math.max(0, SCENES.findIndex((s) => s.id === id));
  return urlCuadro(PARADA[j] ?? 0, bandaDe(n));
};

export const SCENES: Scene[] = [
  {
    id: "hero",
    luz: { h: [0.45, 0.25], v: [0.62, 0.24] },
    alt: {
      en: "Edge of a huge jungle at sunset: a banana hangs from a vine and a mossy path leads into golden light",
      es: "Orilla de una selva enorme al atardecer: una banana cuelga de una liana y un sendero con musgo entra hacia una luz dorada",
    },
    deriva: [0, -1],
    rotulo: { palabra: "MONGLI", palabras: { en: "MONGLI", es: "MONGLI" }, d: 0.5, h: { x: 0.5, y: 0.36, w: 0.62, h: 0.26 }, v: { x: 0.5, y: 0.2, w: 0.86, h: 0.14 }, b: { x: 0.68, y: 0.3, w: 0.36, h: 0.2 } },
    mongli: {
      src: monoSaluda.src,
      asp: 567 / 720,
      d: 0.62,
      h: { c: [0.8, 0.785], alto: 0.3, d: 0.7 },
      v: { c: [0.25, 0.375], alto: 0.17 },
      b: { c: [0.86, 0.68], alto: 0.36 },
      ventana: [0, 0, 0.3, 0.55],
      fondo: [1.35, 1.3],
      sombra: 0.32,
      tinte: [0.9, 0.93, 0.98],
    },
    tarjetas: [],
  },
  {
    id: "e1",
    luz: { h: [0.52, 0.3], v: [0.54, 0.37] },
    alt: {
      en: "Deeper in the jungle, thick vines and old chains hang on both sides of the path",
      es: "Más adentro de la selva, lianas gruesas y cadenas viejas cuelgan a los lados del sendero",
    },
    deriva: [1, 0],
    rotulo: { palabra: "VINES", palabras: { en: "VINES", es: "LIANAS" }, d: 0.5, h: { x: 0.5, y: 0.36, w: 0.66, h: 0.26 }, v: { x: 0.5, y: 0.24, w: 0.86, h: 0.14 }, b: { x: 0.5, y: 0.3, w: 0.5, h: 0.2 } },
    mongli: {
      src: monoCohete.src,
      asp: 566 / 720,
      d: 0.6,
      // cruza volando del lado contrario a la tarjeta y sale hacia arriba antes de la escena siguiente.
      // La curva empieza y termina FUERA del cuadro: su opacidad solo cambia mientras no se ve (en
      // pantalla siempre va opaco; la entrada y la salida visibles son el vuelo, ~0.75 pantallas).
      h: { c: [0.23, 0.52], alto: 0.27, vuelo: [[-0.35, 0.95], [0.15, 0.62], [0.3, 0.45], [0.55, -0.65]] },
      v: { c: [0.4, 0.4], alto: 0.17, vuelo: [[-0.6, 0.55], [0.2, 0.44], [0.65, 0.36], [1.75, 0]] },
      ventana: [0.52, 0.55, 0.83, 0.86],
      sombra: 0,
      tinte: [1, 0.96, 0.88],
      espejo: true,
    },
    tarjetas: [
      {
        pos: "izq",
        en: { kicker: "01 · Today", titulo: "Moving pesos still means climbing old vines.", texto: "Middlemen, banking hours and fees nobody explains before you pay." },
        es: { kicker: "01 · Hoy", titulo: "Mover pesos todavía es trepar lianas viejas.", texto: "Intermediarios, horarios bancarios y comisiones que nadie te explica antes de pagar." },
      },
      {
        pos: "der",
        en: { kicker: "The idea", titulo: "Mongli takes a shortcut.", texto: "One API to verify users, quote pesos and make test payments on Stellar, plus passkey wallets in the browser and proposed pricing in pesos. A testnet beta today." },
        es: { kicker: "La idea", titulo: "Mongli corta camino.", texto: "Una API para verificar usuarios, cotizar pesos y hacer pagos de prueba sobre Stellar, más wallets con passkey en el navegador y una propuesta de precios en pesos. Hoy, beta en testnet." },
      },
    ],
  },
  {
    id: "e2",
    luz: { h: [0.44, 0.08], v: [0.4, 0.07] },
    alt: {
      en: "Jungle-covered stone ruins at dusk; in the distance, a rope bridge disappears into golden mist",
      es: "Ruinas de piedra cubiertas de selva al anochecer; a lo lejos, un puente colgante entra en la neblina dorada",
    },
    deriva: [0, 1],
    rotulo: { palabra: "VERIFY", palabras: { en: "VERIFY", es: "VERIFICA" }, d: 0.28, h: { x: 0.5, y: 0.33, w: 0.7, h: 0.24 }, v: { x: 0.5, y: 0.36, w: 0.88, h: 0.12 }, b: { x: 0.5, y: 0.3, w: 0.5, h: 0.2 } },
    tarjetas: [
      {
        pos: "izq",
        en: { kicker: "02 · Verification · Live", titulo: "First, know who is who.", texto: "CLABE with its bank, RFC, CURP, email and Stellar addresses, validated in milliseconds by the real API." },
        es: { kicker: "02 · Verificación · En vivo", titulo: "Primero, saber quién es quién.", texto: "CLABE con su banco, RFC, CURP, correo y direcciones de Stellar, validados en milisegundos por la API real." },
      },
      {
        pos: "der",
        en: { kicker: "Wallets · Testnet", titulo: "Your fingerprint is the key.", texto: "Passkey wallets: the signature lives on your device, no seed phrases. They already work on Stellar testnet." },
        es: { kicker: "Wallets · Testnet", titulo: "Tu huella es la llave.", texto: "Wallets con passkey: la firma vive en tu dispositivo, sin frases semilla. Ya funcionan en la testnet de Stellar." },
      },
    ],
  },
  {
    id: "e3",
    luz: { h: [0.7, 0.08], v: [0.49, 0.07] },
    alt: {
      en: "The path continues over a rope bridge across a misty canyon, at blue hour",
      es: "El sendero sigue por un puente colgante de cuerda que cruza un cañón con neblina, a la hora azul",
    },
    deriva: [-1, 0],
    rotulo: { palabra: "BRIDGE", palabras: { en: "BRIDGE", es: "PUENTE" }, d: 0.13, h: { x: 0.55, y: 0.49, w: 0.68, h: 0.26 }, v: { x: 0.5, y: 0.3, w: 0.86, h: 0.14 }, b: { x: 0.5, y: 0.3, w: 0.5, h: 0.2 } },
    tarjetas: [
      {
        pos: "izq",
        en: { kicker: "03 · Ramps", titulo: "A bridge from pesos to digital dollars.", texto: "A real MXN to USDC or XLM quote, valid for 2 minutes, with every fee in plain sight." },
        es: { kicker: "03 · Rampas", titulo: "Un puente de pesos a dólares digitales.", texto: "Cotización real de MXN a USDC o XLM, válida 2 minutos, con cada comisión a la vista." },
      },
      {
        pos: "der",
        en: { kicker: "Beta · Testnet", titulo: "There and back.", texto: "Deposit by SPEI and withdraw to your CLABE. Today the SPEI and the withdrawal are simulated, but the deposit really settles on Stellar testnet, with a public hash on /evidencia. Connecting the Etherfuse sandbox is the next step." },
        es: { kicker: "Beta · Testnet", titulo: "Ida y vuelta.", texto: "Depósito por SPEI y retiro a tu CLABE. Hoy el SPEI y el retiro son simulados, pero el depósito se liquida de verdad en la testnet de Stellar, con hash público en /evidencia. Conectar el sandbox de Etherfuse es el siguiente paso." },
      },
    ],
  },
  {
    id: "e4",
    luz: { h: [0.53, 0.56], v: [0.6, 0.51] },
    alt: {
      en: "The jungle at night under the stars, with fireflies linked by threads of light like a network",
      es: "Selva de noche bajo las estrellas, con luciérnagas unidas por hilos de luz como una red",
    },
    deriva: [0, -1],
    rotulo: { palabra: "NETWORK", palabras: { en: "NETWORK", es: "LA RED" }, d: 0.2, h: { x: 0.5, y: 0.42, w: 0.72, h: 0.28 }, v: { x: 0.5, y: 0.29, w: 0.86, h: 0.14 }, b: { x: 0.5, y: 0.3, w: 0.5, h: 0.2 } },
    tarjetas: [
      {
        pos: "izq",
        en: { kicker: "04 · Stellar network", titulo: "A network that closes every 5 seconds.", texto: "A base fee of 0.00001 XLM per operation and natively issued USDC." },
        es: { kicker: "04 · Red Stellar", titulo: "Una red que cierra cada 5 segundos.", texto: "Comisión base de 0.00001 XLM por operación y USDC emitido de forma nativa." },
      },
      {
        pos: "der",
        en: { kicker: "Live", titulo: "We watch its pulse.", texto: "Our status page checks mainnet and testnet on every run, with their real latency." },
        es: { kicker: "En vivo", titulo: "La vemos latir.", texto: "Nuestra página de estado consulta mainnet y testnet en cada revisión, con su latencia real." },
      },
    ],
  },
  {
    id: "e5",
    luz: { h: [0.72, 0.32], v: [0.74, 0.26] },
    alt: {
      en: "A banana grove at night: bunches of ripe bananas glow on both sides of the path",
      es: "Platanar de noche: racimos de bananas maduras que brillan a los lados del sendero",
    },
    deriva: [1, 0],
    rotulo: { palabra: "API", palabras: { en: "API", es: "API" }, d: 0.4, h: { x: 0.18, y: 0.36, w: 0.28, h: 0.3 }, v: { x: 0.5, y: 0.3, w: 0.62, h: 0.14, d: 0.7 }, b: { x: 0.2, y: 0.33, w: 0.3, h: 0.22 } },
    mongli: {
      src: monoDev.src,
      asp: 487 / 720,
      d: 0.5,
      // sentado en la liana que cruza el platanar en diagonal (en las dos orientaciones): la liana está más
      // cerca (profundidad 0.96–0.98) y le tapaba las piernas, así que va siempre al frente
      h: { c: [0.73, 0.7], alto: 0.3, d: 0.86, frente: true },
      v: { c: [0.8, 0.565], alto: 0.14, d: 0.86, frente: true },
      ventana: [0.3, 0.45, 0.62, 0.77],
      fondo: [1.35, 1],
      sombra: 0.4,
      tinte: [1, 0.96, 0.88],
    },
    tarjetas: [
      {
        pos: "izq",
        en: { kicker: "05 · Developers", titulo: "A bunch of tools.", texto: "An instant test environment, webhooks signed with Standard Webhooks and an OpenAPI 3.1 spec." },
        es: { kicker: "05 · Desarrolladores", titulo: "Un racimo de herramientas.", texto: "Entorno de pruebas al instante, webhooks firmados con Standard Webhooks y especificación OpenAPI 3.1." },
      },
    ],
  },
  {
    id: "e6",
    luz: { h: [0.44, 0.57], v: [0.52, 0.64] },
    alt: {
      en: "At the end of the path, a waterfall with a golden cave behind it",
      es: "Al final del sendero, una cascada con una cueva dorada detrás",
    },
    deriva: [0, 1],
    rotulo: { palabra: "BALANCE", palabras: { en: "BALANCE", es: "CUADRA" }, d: 0.12, h: { x: 0.5, y: 0.4, w: 0.62, h: 0.26 }, v: { x: 0.58, y: 0.26, w: 0.68, h: 0.14 }, b: { x: 0.5, y: 0.3, w: 0.5, h: 0.2 } },
    tarjetas: [
      {
        pos: "der",
        en: { kicker: "06 · Guarantees", titulo: "Every peso has to add up.", texto: "A double-entry ledger and state transitions in a Postgres schema tested in CI. Deploying it comes later." },
        es: { kicker: "06 · Garantías", titulo: "Cada peso tiene que cuadrar.", texto: "Ledger de doble partida y transiciones de estado en un esquema de Postgres probado en CI. Desplegarlo viene después." },
      },
    ],
  },
];

/** Fija la palabra que dibujan el shader y el respaldo DOM (rotulo.palabra) en el idioma de la página. Solo en
    el cliente, antes de iniciar(): el controlador y capas.ts leen rotulo.palabra. */
export function usarIdioma(lang: Lang) {
  for (const s of SCENES) s.rotulo.palabra = s.rotulo.palabras[lang];
}

/** Tarjetas en orden (índice global: 0 = primera de e1 … 9 = e6), con su escena y su lugar en ella. */
export type CardRef = { scene: number; k: number; n: number; card: Card };

export const CARDS: CardRef[] = SCENES.flatMap((s, j) => s.tarjetas.map((card, k) => ({ scene: j, k, n: s.tarjetas.length, card })));

/** Única tarjeta junto a la que puede estar Mongli en cada escena (índices globales): «Mongli corta
    camino» (e1) y Desarrolladores (e5). Ninguna otra (montos, llaves, seguridad). */
export const CON_MONGLI = new Set([1, 8]);
