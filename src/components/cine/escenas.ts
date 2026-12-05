/* Datos del recorrido: escenas (imagen + profundidad) y una "diapositiva" por tarjeta.
   Imágenes en public/cine/v2: {id}.webp (2560×1456), {id}_depth.png (1280×728, blanco = cerca),
   {id}_m.webp (1456×2560, vertical) y {id}_m_depth.png (728×1280). */

export type Pos = "izq" | "der" | "centro";
export type Card = { pos: Pos; kicker: string; titulo: string; texto: string };
export type Scene = {
  id: string;
  alt: string;
  /** Dirección de la deriva leve de la cámara (se multiplica por un margen seguro). */
  deriva: [number, number];
  tarjetas: Card[];
};

export const DIR = "/cine/v2";

export const src = (id: string, vertical: boolean) => ({
  img: `${DIR}/${id}${vertical ? "_m" : ""}.webp`,
  dep: `${DIR}/${id}${vertical ? "_m" : ""}_depth.png`,
});

export const SCENES: Scene[] = [
  {
    id: "hero",
    alt: "Una banana cuelga de una liana sobre la selva al anochecer",
    deriva: [0, -1],
    tarjetas: [],
  },
  {
    id: "e1",
    alt: "Lianas viejas y cadenas oxidadas en una selva oscura",
    deriva: [1, 0],
    tarjetas: [
      { pos: "izq", kicker: "01 · Hoy", titulo: "Mover pesos todavía es trepar lianas viejas.", texto: "Intermediarios, horarios bancarios y comisiones que nadie te explica antes de pagar." },
      { pos: "der", kicker: "La idea", titulo: "Mongli corta camino.", texto: "Una API para verificar, abrir wallets y convertir pesos sobre Stellar, con precios públicos en pesos." },
    ],
  },
  {
    id: "e2",
    alt: "Disco de piedra cubierto de musgo con glifos dorados que brillan, frente a un templo en la selva",
    deriva: [0, 1],
    tarjetas: [
      { pos: "izq", kicker: "02 · Verificación · En vivo", titulo: "Primero, saber quién es quién.", texto: "CLABE con su banco, RFC, CURP, correo y direcciones de Stellar, validados en milisegundos por la API real." },
      { pos: "der", kicker: "Wallets · Testnet", titulo: "Tu huella es la llave.", texto: "Wallets con passkey: la firma vive en tu dispositivo, sin frases semilla. Ya funcionan en la testnet de Stellar." },
    ],
  },
  {
    id: "e3",
    alt: "Puente colgante de cuerda que cruza un cañón con neblina al atardecer",
    deriva: [-1, 0],
    tarjetas: [
      { pos: "izq", kicker: "03 · Rampas", titulo: "Un puente de pesos a dólares digitales.", texto: "Cotización real de MXN a USDC o XLM, válida 2 minutos, con cada comisión a la vista." },
      { pos: "der", kicker: "Beta · Testnet", titulo: "Ida y vuelta.", texto: "Depósito por SPEI y retiro a tu CLABE. Hoy el SPEI es simulado, pero el depósito se liquida de verdad en la testnet de Stellar, con hash público en /evidencia. Conectar el sandbox de Etherfuse es el siguiente paso." },
    ],
  },
  {
    id: "e4",
    alt: "Cielo estrellado sobre la selva con luciérnagas unidas como una constelación",
    deriva: [0, -1],
    tarjetas: [
      { pos: "izq", kicker: "04 · Red Stellar", titulo: "Una red que cierra cada 5 segundos.", texto: "Comisión base de 0.00001 XLM por operación y USDC emitido de forma nativa." },
      { pos: "der", kicker: "En vivo", titulo: "La vemos latir.", texto: "Nuestra página de estado consulta mainnet y testnet en cada revisión, con su latencia real." },
    ],
  },
  {
    id: "e5",
    alt: "Racimo de bananas maduras que brillan entre hojas grandes",
    deriva: [1, 0],
    tarjetas: [
      { pos: "izq", kicker: "05 · Desarrolladores", titulo: "Un racimo de herramientas.", texto: "Llaves sk_test al instante, webhooks firmados con el estándar Standard Webhooks y especificación OpenAPI 3.1." },
    ],
  },
  {
    id: "e6",
    alt: "Cueva dorada detrás de una cascada",
    deriva: [0, 1],
    tarjetas: [
      { pos: "der", kicker: "06 · Garantías", titulo: "Cada peso tiene que cuadrar.", texto: "Ledger de doble partida, idempotencia y transiciones de estado validadas en la base. Conectarla en producción viene después." },
    ],
  },
];

/** Diapositivas en orden: la 0 es la portada (hero); luego una por tarjeta. */
export type Slide = { scene: number; card: Card | null; first: boolean };

export const SLIDES: Slide[] = SCENES.flatMap((s, i): Slide[] =>
  s.tarjetas.length === 0
    ? [{ scene: i, card: null, first: true }]
    : s.tarjetas.map((c, k) => ({ scene: i, card: c, first: k === 0 })),
);

/** Primera y última diapositiva de cada escena (índices en SLIDES). */
export const SPANS = SCENES.map((_, i) => {
  const idx = SLIDES.flatMap((s, k) => (s.scene === i ? [k] : []));
  return { first: idx[0], last: idx[idx.length - 1] };
});
