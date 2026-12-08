/* Controlador del recorrido: UN solo bucle requestAnimationFrame que lee el scroll, lo suaviza y,
   con ese mismo valor, mueve la cámara del canvas fijo, las tarjetas, la barra de progreso y el
   polvo de luciérnagas. Así imagen y textos nunca se desfasan.
   - Ritmo fijo: cada escena mide lo mismo (--cine-L); los tiempos de cada capa salen de RITMO
     (camara.ts) en u de la escena. Las tarjetas viven en una capa sticky y se mueven solo con s.
   - Piso de tiempo: cada transición sigue a su objetivo con un límite de velocidad (ms por unidad),
     así un flick no la "salta" en un cuadro. Las escenas que no se dibujan toman su objetivo al
     instante, y al volver a dibujarse su título entra animado.
   - El bucle se detiene si el recorrido no está en pantalla o la pestaña está oculta.
   - El canvas tiene alto estable (lvh o el máximo visto) y solo se reasigna si cambia el ancho
     (u orientación): la barra de direcciones del celular no lo borra ni lo hace parpadear.
   - Sin WebGL (o si se pierde el contexto) las escenas se ven con <img> + disolvencia por CSS; los
     títulos grandes como texto DOM (letra por letra) y Mongli como <img>.
   - Títulos grandes y Mongli (capas.ts) se componen DENTRO del shader con el mismo valor suavizado. */

import { anchoPorPx, lugarMongli as lugarM, lugarRotulo as lugarR, poseCapas, rasterizar, TITULO_A, visTitulo, type CapaStats, type Forma } from "./capas";
import { LARGO, PRIMERA, Z0, cadenaT, camaraEscena, clamp, faseDe, mezclaAt, nuevoRitmo, paso, ritmo, sceneCoord, sceneY, smooth, uDe, type Cam, type Mix, type Ritmo } from "./camara";
import { CADENA, CARDS, NIVELES, PARADA, SCENES, bandaDe, claveCuadro, urlCuadro, urlCuadroProf, urlImg, type Nivel } from "./escenas";
import { Motor, newOver, type Over, type Want } from "./motor";
import { TONO } from "./tono";
import { MS, mezclaQuieta, nuevaMezcla, nuevoSeg, pasoMezcla, pasoSeg, visT } from "./seguidores";

export type Els = {
  root: HTMLElement;
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  layers: HTMLElement;
  imgs: HTMLImageElement[];
  dust: HTMLCanvasElement;
  fx: HTMLElement;
  bar: HTMLElement;
  /** Las 7 escenas (bloques vacíos que dan el largo del scroll). */
  escenas: HTMLElement[];
  /** h1 de la portada + DESLIZA. */
  hero: HTMLElement;
  /** Tarjetas en orden global (CARDS). */
  cards: HTMLElement[];
  finale: HTMLElement;
  /** Respaldo DOM de las capas 3D (solo se ve en modo CSS): un título y, si hay, un Mongli por escena. */
  decoT: HTMLElement[];
  decoM: (HTMLImageElement | undefined)[];
};

type Stats = {
  mode: "gl" | "css";
  dts: number[];
  sampling: boolean;
  samples: { s: number; lum: number[] }[];
  blank: number;
  maxJump: number;
  draws: number;
  held: number;
  reallocs: () => number;
  state: Record<string, unknown>;
  /** Capas que se ven (títulos y Mongli): lo que recibe el shader o, en modo CSS, el respaldo DOM. */
  capas: CapaStats[];
  /** Escenas que pide el scroll (puede diferir de lo dibujado mientras se sostiene o se salta). */
  objetivo: { a: string; b: string; m: number };
  fuente: string;
  /** Escena dominante y u dentro de ella (del scroll suavizado). */
  ritmo: { j: number; u: number };
  fase: string;
  /** Objetivos y valores seguidos (con piso de tiempo) de cada escena; opacidad de cada tarjeta. */
  objetivos: { e: number; sal: number; sheen: number; mongli: number; tarjetas: number[] }[];
  seguidores: { e: number; sal: number; mongli: number; tarjetas: number[]; mShown: number; x: number };
  tarjetas: number[];
  /** Todo convergió (seguidores en su objetivo y scroll suavizado en el real). */
  estable: boolean;
  /** 1 pantalla (100svh) en px y tops de las escenas + final. */
  pantalla: number;
  tops: number[];
  /** Tiempo de rasterizado de títulos (ms): último y máximo. */
  raster: { ultimo: number; max: number; ancho: number };
  dpr: number;
  /** Nivel de imagen elegido (h2560 o v1456). */
  nivel: Nivel;
  /** Texturas residentes del motor con sus bytes estimados (w·h·bpp·4/3 con mipmaps) y el pico. */
  gpu: unknown;
  /** Decodificaciones (createImageBitmap): cuántas, ms totales y cuántas en curso. */
  decodes: { n: number; ms: number; enCurso: number };
  /** Últimas subidas a la GPU: {key, tipo, ms}. */
  subidas: unknown[];
  /** Cola de carga: en curso, en espera, decodificado sin subir y bytes de bitmaps vivos. */
  cola: unknown;
  /** Escenas pedidas al motor (máx. 3) y títulos con textura. */
  residentes: string[];
  titulos: string[];
  /** rAF del controlador en total (para medir el bucle en reposo). */
  rafs: number;
  /** Fuerza un cuadro ya (el panel de pruebas puede correr a pocos cuadros por segundo). */
  paso: () => void;
  /** Grano del shader (fuerza A y frecuencia f, editables para calibrar) y redibujo forzado. */
  grano: { A: number; f: number; b: number; k: number } | null;
  redibujar: () => void;
};

const SUAVE = 0.12; // amortiguación del scroll por cuadro (a 60 fps)
const PUNTERO = 0.016; // fuerza del paralaje por puntero (desplazamiento máx. ~0.009)
/* ms mínimos de la disolvencia de un salto; si el título que se va necesita más (nunca se apaga más
   rápido que MS.sal), el salto dura más. */
const FUNDIDO_SALTO = 450;
/* Si las fuentes del sitio no llegan, se usa la que haya después de este tiempo (la portada nunca
   se queda sin título). */
const ESPERA_FUENTE = 2500;
/** Alto (px) por debajo del cual una pantalla apaisada usa la forma "b" (celular girado). */
const BAJA_H = 560;
/* Salto de scroll (Inicio/Fin, arrastrar la barra, un "fling" muy rápido): si el valor suavizado
   queda a más de SALTO pantallas del real, no recorremos todas las escenas intermedias: lo acercamos
   a RESTO pantallas del destino y pasamos con una sola disolvencia desde lo que se veía. */
const SALTO = 1;
const RESTO = 0.15;
/* Piso de tiempo: ms mínimos por unidad de cada transición (MS en seguidores.ts; no depende de los fps). */

const ease = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIn = (t: number) => t * t * t;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const mismos = (a: readonly (string | null)[], b: readonly (string | null)[]) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const copiar = (dst: string[], src: readonly string[]) => {
  dst.length = 0;
  for (const x of src) dst.push(x);
};
/** requestIdleCallback con tope de 1500 ms (respaldo: setTimeout). Devuelve un id distinto de 0. */
const ric = (f: () => void): number =>
  typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(f, { timeout: 1500 }) + 1 : window.setTimeout(f, 200) + 1;

export function iniciar(el: Els): () => void {
  const qs = new URLSearchParams(window.location.search);
  const test = qs.get("cine") === "prueba";
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches || (test && qs.get("movimiento") === "reducido");
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const forceCss = test && qs.get("webgl") === "no";
  /** Con ?cine=prueba&piso=no los seguidores toman el objetivo al instante (barridos deterministas). */
  const piso = !(test && qs.get("piso") === "no");
  /** Con ?cine=prueba&suave=no el scroll no se amortigua (para pruebas). */
  const suave = !(test && qs.get("suave") === "no");

  /* Densidad de píxeles: tope 2 (también en táctil). Si en táctil los primeros cuadros en movimiento
     van lentos, se baja una sola vez a 1.5 y se recuerda en la sesión. En pruebas no se adapta. */
  const qDpr = Number(qs.get("dpr"));
  let dprCap = 2;
  let adapt = coarse && !test;
  if (test && (qDpr === 1.5 || qDpr === 2)) dprCap = qDpr;
  else if (adapt) {
    try {
      if (window.sessionStorage.getItem("cine-dpr") === "1.5") {
        dprCap = 1.5;
        adapt = false;
      }
    } catch {
      /* sin sessionStorage: se adapta igual, sin recordar */
    }
  }
  const dtsMov: number[] = [];
  let bajarDpr = false;

  let alive = true;
  let mode: "gl" | "css" = "css";
  let glShown = false;
  let motor: Motor | null = null;
  /** Las <img> de respaldo están quitadas (display:none y sin src): WebGL al frente con contexto vivo. */
  let capasFuera = false;
  let capasTimer = 0;
  /** Muestra las <img> de respaldo (sincronizadas con la escena) en este mismo cuadro. */
  const ponerCapas = () => {
    window.clearTimeout(capasTimer);
    capasTimer = 0;
    el.layers.style.display = "";
    el.layers.style.visibility = "";
    if (capasFuera) {
      capasFuera = false;
      layerO.fill(-1);
    }
    if (sync) syncLayers(sync.lo, sync.hi, sync.mS, sync.camL, sync.camH);
  };
  const showCss = () => {
    mode = "css";
    glShown = false;
    // Las <img> se sincronizan con la escena en este mismo cuadro (salen de la caché HTTP): el canvas
    // perdido se quita sin fundido para no mostrar su búfer vacío (negro) mientras se desvanece.
    el.canvas.style.transition = "none";
    el.canvas.removeAttribute("data-on");
    void el.canvas.offsetWidth;
    el.canvas.style.transition = "";
    el.root.dataset.cineModo = "css";
    delete el.root.dataset.cineDibuja;
    ponerCapas();
    // un salto o una escena sostenida a medias ya no se pueden terminar sin WebGL: se sueltan (si no,
    // la mezcla quedaba congelada en la escena del salto)
    jump = null;
    held = null;
    dirty = true;
    wake();
  };
  /** Si una <img> de respaldo baja la misma URL, el motor espera a que termine (sale de caché). */
  const esperar = (url: string): Promise<void> | null => {
    const abs = new URL(url, window.location.href).href;
    for (const im of el.imgs) {
      if (!im || im.complete) continue;
      if ((im.currentSrc || im.src) !== abs) continue;
      return new Promise((r) => {
        const fin = () => {
          im.removeEventListener("load", fin);
          im.removeEventListener("error", fin);
          r();
        };
        im.addEventListener("load", fin);
        im.addEventListener("error", fin);
      });
    }
    return null;
  };
  if (!forceCss) {
    motor = new Motor(el.canvas, {
      preserve: test,
      onLost: showCss,
      onRestored: () => {
        // el respaldo DOM (títulos y Mongli) sigue visible hasta que WebGL vuelva a dibujar
        mode = "gl";
        dirty = true;
        wake();
      },
      onCarga: () => wake(),
      esperar,
    }, Z0);
    // la cadena de cuadros de la selva: su clave sigue a la banda (h/v) del nivel actual
    motor.cadena = {
      n: CADENA.n,
      z: CADENA.z,
      claves: (i) => (bandaDe(nivel) === "h" ? [claveCuadro(i, "h"), claveCuadro(i, "v")] : [claveCuadro(i, "v"), claveCuadro(i, "h")]),
      tono: TONO,
    };
    if (motor.ok) mode = "gl";
    else if (!motor.waiting) {
      motor.dispose();
      motor = null;
    }
  }
  // Al volver a la ruta (<Activity>) el canvas conserva su último cuadro y las <img> pueden seguir
  // ocultas: se muestran (sincronizadas) debajo hasta que WebGL vuelva a dibujar.
  el.layers.style.visibility = "";
  el.layers.style.display = "";
  if (mode === "css") el.canvas.removeAttribute("data-on");
  el.root.dataset.cineModo = mode;
  // el grano SVG se quita solo cuando WebGL ya dibujó (antes se ve la <img> y debe llevar su grano)
  if (glShown) el.root.dataset.cineDibuja = "";
  else delete el.root.dataset.cineDibuja;

  /* ---------- viewport estable ---------- */
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none";
  if (CSS.supports("height", "100lvh")) probe.style.height = "100lvh";
  document.body.appendChild(probe);

  let vw = 0;
  let vh = 0;
  let vdpr = 0;
  let vertical = false;
  /** Pantalla apaisada de poca altura (celular girado): los títulos van más chicos y arriba. */
  let baja = false;
  /* Nivel de imagen: h2560 en horizontal y v1456 en vertical (un nivel menor para DPR ≤ 1.5 perdía
     detalle fino en follaje y estrellas al compararlo contra el original sin pérdida, así que se quitó). */
  let nivel: Nivel = "h2560";
  const elegirNivel = () => (nivel = vw < vh ? "v1456" : "h2560");
  /** Ancho del canvas con el que se rasterizaron los títulos (si cambia > 15 %, se rehacen). */
  let rasterW = 0;
  const dctx = el.dust.getContext("2d");
  const dustDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  /** true si se reasignó el canvas. */
  const viewport = () => {
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = Math.round(Math.max(window.innerHeight, probe.getBoundingClientRect().height));
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    // En táctil el alto solo crece (la barra de direcciones no reasigna nada); con ratón se sigue
    // el alto real (si no, al achicar la ventana la imagen quedaba descentrada hacia abajo).
    // El zoom del navegador cambia ancho y devicePixelRatio: también reasigna (si no, se ve borroso).
    if (w !== vw || dpr !== vdpr || (!coarse && h !== vh)) {
      vw = w;
      vh = h;
      vdpr = dpr;
    } else if (h > vh) {
      vh = h;
    } else return false;
    el.root.style.setProperty("--cine-h", `${vh}px`);
    const nv = vw < vh;
    if (nv !== vertical) {
      // las poses guardadas (lo último visto y el salto) se calcularon con el otro aspecto: mientras
      // llegan las imágenes de la nueva orientación se sostiene la escena sin sus capas (nunca corridas)
      for (const o of [lastO, jumpO]) o.tA = o.sA = o.shS = 0;
      holdTA = holdSA = holdShS = 0;
      jumpTA = jumpSA = jumpShS = 0;
    }
    vertical = nv;
    baja = !vertical && vh < BAJA_H;
    elegirNivel();
    if (motor) {
      motor.dpr = dpr;
      motor.dprNativo = window.devicePixelRatio || 1;
    }
    motor?.resize(Math.round(vw * dpr), Math.round(vh * dpr));
    // títulos nítidos: si el canvas cambió mucho de ancho, se vuelven a rasterizar a su nuevo tamaño
    if (motor && rasterW && Math.abs(el.canvas.width - rasterW) / rasterW > 0.15) {
      rasterW = el.canvas.width;
      motor.invalidarTitulos();
    }
    el.dust.width = Math.round(vw * dustDpr);
    el.dust.height = Math.round(vh * dustDpr);
    layoutDeco();
    dirty = true;
    return true;
  };

  /* ---------- medidas del documento (solo cambian si cambia el layout) ---------- */
  /** tops (px del documento) de las 7 escenas + el final. */
  let tops: number[] = [];
  /** 1 pantalla (100svh) en px: (tops[2] − tops[1]) / largo de escena; la barra de iOS no la mueve. */
  let P = 800;
  let maxScroll = 1;
  let layoutW = 0; // ancho del documento con el que se midieron los tops
  let anchorS = -1; // posición (coordenada de escena) real y suavizada del último cuadro con ese ancho
  let anchorSm = -1;
  const measure = () => {
    const w = document.documentElement.clientWidth;
    const y = window.scrollY;
    tops = el.escenas.map((s) => s.getBoundingClientRect().top + y);
    tops.push(el.finale.getBoundingClientRect().top + y);
    const L = parseFloat(getComputedStyle(el.root).getPropertyValue("--cine-L")) / 100 || LARGO;
    const d = tops.length > 2 ? tops[2] - tops[1] : 0;
    P = d > 10 ? d / L : window.innerHeight || 800;
    // Al girar el teléfono (o cambiar el ancho) las escenas cambian de alto: sin esto el mismo scrollY
    // caía en otra escena. Se vuelve al mismo punto.
    if (layoutW && w !== layoutW && anchorS >= 0) {
      const target = Math.round(sceneY(anchorS, tops));
      if (Math.abs(target - y) > 1) window.scrollTo({ top: target, behavior: "instant" });
      ySm = sceneY(anchorSm, tops);
    }
    layoutW = w;
    maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    dirty = true;
  };

  /* ---------- puntero y giroscopio ---------- */
  const ptT = [0, 0];
  const pt = [0, 0];
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") return; // en táctil manda el giroscopio
    ptT[0] = (e.clientX / window.innerWidth - 0.5) * 2;
    ptT[1] = (e.clientY / window.innerHeight - 0.5) * 2;
    wake();
  };
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    ptT[0] = clamp(e.gamma / 30, -1, 1);
    ptT[1] = clamp((e.beta - 45) / 30, -1, 1);
    wake();
  };

  /* ---------- polvo de luciérnagas (determinista, sin Math.random) ---------- */
  const N = coarse ? 24 : 52;
  const rnd = (i: number, k: number) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const ps = Array.from({ length: N }, (_, i) => ({ x: rnd(i, 1), y: rnd(i, 2), z: rnd(i, 3), v: 0.2 + rnd(i, 4) * 0.6 }));
  /* Capa cercana con bokeh: pocos discos grandes y desenfocados que se abren desde el centro al
     avanzar (la cámara "vuela" entre ellos) y brillan más en el paso de cámara. */
  const NB = coarse ? 6 : 10;
  const bk = Array.from({ length: NB }, (_, i) => ({ x: 0.5 + (rnd(i, 11) - 0.5) * 1.1, y: 0.5 + (rnd(i, 12) - 0.5) * 1.1, z: rnd(i, 13) }));
  let semilla = 100;
  let bokeh: HTMLCanvasElement | null = null;
  const spriteBokeh = () => {
    if (bokeh) return bokeh;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d");
    if (x) {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,232,160,0.95)");
      g.addColorStop(0.55, "rgba(255,214,110,0.6)");
      g.addColorStop(0.8, "rgba(255,205,90,0.22)");
      g.addColorStop(1, "rgba(255,200,80,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
    }
    return (bokeh = c);
  };
  let dustClear = false;
  /** dv: avance del scroll en este cuadro (pantallas); dt: ms del cuadro (la deriva propia escala con
      el tiempo, así a 30 Hz en reposo se mueve igual que a 60). */
  const drawDust = (now: number, dt: number, dv: number, o: number, mix: number) => {
    if (!dctx || quiet) return;
    const W = el.dust.width;
    const H = el.dust.height;
    if (o <= 0.01) {
      if (!dustClear) dctx.clearRect(0, 0, W, H);
      dustClear = true;
      return;
    }
    dustClear = false;
    const kt = dt / 16.67;
    dctx.clearRect(0, 0, W, H);
    // color fijo y la intensidad con globalAlpha: sin crear una cadena rgba() por partícula
    dctx.fillStyle = "rgb(255,214,90)";
    for (const p of ps) {
      p.y -= 0.0004 * p.v * kt + dv * p.z * 0.6;
      p.x += Math.sin(now / 3000 + p.z * 9) * 0.0002 * kt;
      if (p.y < -0.02) p.y = 1.02;
      if (p.y > 1.02) p.y = -0.02;
      dctx.globalAlpha = clamp((0.1 + p.z * 0.35 * (0.6 + 0.4 * Math.sin(now / 700 + p.z * 20))) * o);
      dctx.beginPath();
      dctx.arc(p.x * W, p.y * H, (0.7 + p.z * 1.9) * dustDpr, 0, 7);
      dctx.fill();
    }
    // capa cercana: se abre desde el centro con el avance y sube más rápido que la página
    const spr = spriteBokeh();
    const ratio = Math.exp(dv * 0.55);
    const amp = 1 + 1.5 * Math.sin(Math.PI * clamp(mix));
    for (const b of bk) {
      b.x = 0.5 + (b.x - 0.5) * ratio + Math.sin(now / 4000 + b.z * 7) * 0.00015 * kt;
      b.y = 0.5 + (b.y - 0.5) * ratio - dv * 1.4;
      const dx = b.x - 0.5;
      const dy = b.y - 0.5;
      if (b.x < -0.15 || b.x > 1.15 || b.y < -0.15 || b.y > 1.15) {
        // sale de la pantalla: renace cerca del centro (al avanzar) o en la orilla (al retroceder)
        semilla++;
        const a = rnd(semilla, 1) * 6.2832;
        const r = ratio >= 1 ? 0.06 + rnd(semilla, 2) * 0.2 : 0.62;
        b.x = 0.5 + Math.cos(a) * r;
        b.y = 0.5 + Math.sin(a) * r;
        b.z = rnd(semilla, 3);
      } else if (ratio < 1 && dx * dx + dy * dy < 0.0016) {
        semilla++;
        const a = rnd(semilla, 1) * 6.2832;
        b.x = 0.5 + Math.cos(a) * 0.62;
        b.y = 0.5 + Math.sin(a) * 0.62;
      }
      const rad = (10 + 12 * b.z) * dustDpr;
      dctx.globalAlpha = clamp((0.08 + 0.08 * b.z) * o * amp);
      dctx.drawImage(spr, b.x * W - rad, b.y * H - rad, rad * 2, rad * 2);
    }
    dctx.globalAlpha = 1;
  };

  /* ---------- estado ---------- */
  const NS = SCENES.length;
  const NC = CARDS.length;
  let ySm = window.scrollY;
  let yPrevReal = -1;
  let lastT = 0;
  let dirty = true;
  /* Lo último dibujado (para no redibujar un cuadro idéntico). */
  let lastKl = "";
  let lastKh: string | null = null;
  let lastY = NaN;
  let lastM = NaN;
  let lastPx = NaN;
  let lastPy = NaN;
  /** La semilla del grano cambió en este cuadro (4 pasos cada 0.6 s, como el antiguo steps(4)). */
  let granoCambio = false;
  /** Escenas pedidas al motor y títulos con textura (arreglos reutilizados: se comparan uno a uno). */
  const wPrev: string[] = [];
  const tl: string[] = [];
  const tPrev: string[] = [];
  const urg: (string | null)[] = [null, null, null, null, null];
  /** Capas de escena pedidas (máx. 3) y cuadros de la cadena pedidos (máx. 6) en este cuadro. */
  let nCapas = 0;
  let nCuadros = 0;
  const pedir = (k: string | null) => {
    if (k && nCapas < 3 && !wl.includes(k)) {
      wl.push(k);
      nCapas++;
    }
  };
  const pedirK = (k: string) => {
    if (!k || nCuadros >= 6 || wl.includes(k)) return;
    wl.push(k);
    nCuadros++;
  };
  const pedirC = (i: number) => {
    if (i >= 0 && i < CADENA.n) pedirK(claveCuadro(i, bandaDe(nivel)));
  };
  /** Posición en la cadena de lo que toca (tC), de lo último dibujado (shownT) y su velocidad suavizada. */
  let tC = 0;
  let shownT = 0;
  let tPrevC = -1;
  let velC = 0;
  /** La cámara de la cadena está alcanzando su lugar tras un cambio brusco (el bucle no se duerme). */
  let deslizando = false;
  /** Dirección del scroll (se queda con la última mientras está quieto). */
  let dirS = 1;
  /** La vecina de la primera carga ya se puede pedir (después de un momento ocioso). */
  let vecinaOk = false;
  let idleVecina = 0;
  let shownKey: string | null = null; // última escena dibujada a pantalla completa
  let shownCam: Cam | null = null;
  let held: string | null = null; // escena que se sostiene mientras llega la que toca
  /** Salto: d0 = ms que la imagen espera (el título viejo ya casi se fue) antes de disolverse. */
  let jump: { from: string; fromJ: number; tFrom: number; cam: Cam; t0: number; to: number; d0: number; dur: number } | null = null;
  /** Escena mostrada como coordenada continua: lo + mezcla (sigue al objetivo con piso de tiempo). */
  const M = nuevaMezcla();
  /** Modo CSS: escena de la que se salió de golpe (su título y sus tarjetas se apagan a su paso). */
  let cssFuera: { j: number; t0: number; dur: number } | null = null;
  /** Escena dominante del cuadro anterior (para saber de dónde se salta en modo CSS). */
  let domPrev = -1;
  let stageO = -1;
  let stageVisible = true;
  const cardO = el.cards.map(() => -1);
  const cardK = el.cards.map(() => "");
  const cardPE = el.cards.map(() => true);
  /** --luz de cada tarjeta en pasos de 0.5 % (solo se escribe si cambia: cada escritura repinta). */
  const cardLuz = el.cards.map(() => -1);
  const ponLuz = (i: number, luz: number) => {
    const q = Math.round(luz * 2);
    if (q === cardLuz[i]) return;
    cardLuz[i] = q;
    el.cards[i].style.setProperty("--luz", `${q / 2}%`);
  };
  const layerO = el.imgs.map(() => -1);
  let barS = -1;
  let heroK = "";

  /* objetivos y seguidores */
  const obj: Ritmo[] = SCENES.map(() => nuevoRitmo());
  const fol: Ritmo[] = SCENES.map(() => nuevoRitmo());
  const S = nuevoSeg();
  const drawnNow = new Uint8Array(NS);
  /** Factor de las tarjetas de cada escena (se apagan con su escena). */
  const fac = new Float64Array(NS);
  const mix: Mix = { a: 0, b: 0, m: 0 };
  /** Escenas que se piden al motor (reutilizada en cada cuadro). */
  const wl: string[] = [];
  let conv = true;

  /** Clave de la escena j en el nivel actual: `${id}-${nivel}` (una URL por escena y nivel). */
  const keyOf = (j: number) => `${SCENES[j].id}-${nivel}`;
  const idx = new Map<string, number>(SCENES.flatMap((sc, j) => NIVELES.map((n) => [`${sc.id}-${n}`, j] as const)));
  const raster = { ultimo: 0, max: 0, ancho: 0 };
  const wantOf = (key: string): Want => {
    const mc = /^c(\d\d)-([hv])$/.exec(key);
    if (mc) {
      // cuadro de la cadena: imagen + profundidad (sin capas)
      const i = Number(mc[1]);
      const b = mc[2] as "h" | "v";
      return { key, img: urlCuadro(i, b), dep: urlCuadroProf(i, b) };
    }
    const j = idx.get(key) ?? 0;
    const n = key.slice(key.lastIndexOf("-") + 1) as Nivel;
    const v = n !== "h2560";
    const sc = SCENES[j];
    return {
      key,
      // el título se rasteriza cuando ya cargó la fuente del sitio (si no, saldría con otra letra), al
      // ancho con el que se verá (más un margen para la salida hacia la cámara)
      title: () => {
        if (!family || !motor) return null;
        const L = lugarR(j, v ? "v" : baja ? "b" : "h");
        const cw = el.canvas.width || vw;
        // 1.6×: con el zoom de la cámara y la salida hacia ella llega a verse ~1.4× más grande
        const ancho = clamp(L.w * cw * 1.6, 1024, Math.min(3072, motor.maxTex));
        const t0 = performance.now();
        const t = rasterizar(sc.rotulo.palabra, family, ancho);
        raster.ultimo = Math.round((performance.now() - t0) * 10) / 10;
        raster.max = Math.max(raster.max, raster.ultimo);
        raster.ancho = Math.round(ancho);
        rasterW = cw;
        return t;
      },
      sprite: sc.mongli?.src,
      luz: v ? sc.luz.v : sc.luz.h,
    };
  };

  /* ---------- capas 3D: fuente, entrada de la portada y respaldo DOM ---------- */
  let family = "";
  let introT0 = -1;
  const oA = newOver();
  const oB = newOver();
  const lastO = newOver(); // capas de lo último que se vio a pantalla completa (para sostener o fundir)
  const jumpO = newOver();
  const copyOver = (dst: Over, src: Over) => {
    dst.tH.set(src.tH);
    dst.sH.set(src.sH);
    dst.shE.set(src.shE);
    dst.tint.set(src.tint);
    dst.tD = src.tD;
    dst.tA = src.tA;
    dst.tE = src.tE;
    dst.tSal = src.tSal;
    dst.sheen = src.sheen;
    dst.tSh = src.tSh;
    dst.sD = src.sD;
    dst.sF = src.sF;
    dst.sA = src.sA;
    dst.shS = src.shS;
  };
  const formaNow = (): Forma => (vertical ? "v" : baja ? "b" : "h");
  const lugarRotulo = (j: number) => lugarR(j, formaNow());
  const lugarMongli = (j: number) => lugarM(j, formaNow());
  /** Letras del respaldo DOM de cada título (sin espacios). */
  const letras = el.decoT.map((t) => (t ? Array.from(t.querySelectorAll<HTMLElement>("[data-letra]")) : []));
  const letraK = letras.map((ls) => ls.map(() => ""));
  /** Tamaño y lugar del respaldo DOM (texto e <img>) según la orientación. */
  const layoutDeco = () => {
    decoTf.fill("");
    decoMf.fill("");
    for (let j = 0; j < SCENES.length; j++) {
      const sc = SCENES[j];
      const t = el.decoT[j];
      if (t) {
        t.style.transform = "";
        const L = lugarRotulo(j);
        const r = family ? anchoPorPx(sc.rotulo.palabra, family) : 0.62 * sc.rotulo.palabra.length;
        // mismo criterio que en WebGL: ancho máximo y alto máximo
        // el canvas del título lleva 0.22·fs de margen por lado: se descuenta para que mida igual
        const fs = Math.min((L.w * vw) / (r + 0.44), (L.h * vh) / 1.16);
        t.style.left = `${L.x * 100}%`;
        t.style.top = `${L.y * 100}%`;
        t.style.fontSize = `${Math.round(fs)}px`;
      }
      const m = el.decoM[j];
      const mg = sc.mongli;
      if (m && mg) {
        const ML = lugarMongli(j);
        m.style.left = `${ML.c[0] * 100}%`;
        m.style.top = `${ML.c[1] * 100}%`;
        m.style.height = `${ML.alto * 100}%`;
        m.style.transform = `translate(-50%,-50%)${mg.espejo ? " scaleX(-1)" : ""}`;
      }
    }
  };
  // Array.from (no .map): decoM tiene huecos en las escenas sin Mongli y .map los conservaría
  const decoO = Array.from(el.decoT, () => -1);
  const decoMO = Array.from(el.decoM, () => -1);
  const decoTf = Array.from(el.decoT, () => "");
  const decoMf = Array.from(el.decoM, () => "");
  const decoTA = new Float64Array(NS);
  const h1 = el.root.querySelector(".cine-title");
  const famNow = () => getComputedStyle(h1 ?? document.body).fontFamily;
  const setFamily = (fam: string) => {
    if (!alive || family || !fam) return;
    family = fam;
    if (stats) stats.fuente = fam;
    layoutDeco();
    dirty = true;
    wake();
  };
  const fontTimer = window.setTimeout(() => setFamily(famNow()), ESPERA_FUENTE);
  if (document.fonts?.ready) {
    document.fonts.ready
      .then(async () => {
        const fam = famNow();
        try {
          await document.fonts.load(`700 200px ${fam}`, "MONGLIAPVERFCUDST");
        } catch {
          /* se usa la que haya */
        }
        setFamily(fam);
      })
      .catch(() => setFamily(famNow()));
  } else setFamily(famNow());

  const stats: Stats | null = test
    ? {
        mode,
        dts: [],
        sampling: false,
        samples: [],
        blank: 0,
        maxJump: 0,
        draws: 0,
        held: 0,
        reallocs: () => motor?.reallocs ?? 0,
        state: {},
        capas: [],
        objetivo: { a: "hero", b: "hero", m: 0 },
        fuente: "",
        ritmo: { j: 0, u: 0 },
        fase: "",
        objetivos: [],
        seguidores: { e: 0, sal: 0, mongli: 0, tarjetas: [], mShown: 0, x: 0 },
        tarjetas: [],
        estable: false,
        pantalla: 0,
        tops: [],
        raster,
        dpr: 0,
        nivel,
        gpu: null,
        decodes: { n: 0, ms: 0, enCurso: 0 },
        subidas: [],
        cola: null,
        residentes: [],
        titulos: [],
        rafs: 0,
        paso: () => {
          if (alive) tick(performance.now());
        },
        grano: motor?.grano ?? null,
        redibujar: () => {
          dirty = true;
          if (alive) tick(performance.now());
        },
      }
    : null;
  // ?cine=prueba&grano=no: sin grano (para calibrarlo contra el SVG anterior)
  if (test && motor && qs.get("grano") === "no") motor.grano.A = 0;
  let lastLum = -1;
  if (stats) {
    (window as unknown as { __cine?: Stats }).__cine = stats;
    // solo pruebas: acceso al motor (texturas, títulos rasterizados) y medidas que se calculan al
    // leerlas (no en cada cuadro)
    Object.defineProperty(stats, "motor", { get: () => motor, enumerable: false });
    Object.defineProperties(stats, {
      gpu: {
        get: () => {
          const g = motor?.gpu;
          return g ? { ...g, mb: Math.round(g.bytes / 1e4) / 100, picoMb: Math.round(g.pico / 1e4) / 100 } : null;
        },
      },
      cola: { get: () => motor?.cola ?? null },
      decodes: { get: () => (motor ? { n: motor.decodes.n, ms: Math.round(motor.decodes.ms), enCurso: motor.cola.curso } : { n: 0, ms: 0, enCurso: 0 }) },
      subidas: { get: () => motor?.subidas ?? [] },
    });
  }

  /* <img> de respaldo: sincronizadas con la escena para que al cargar a media página, al perder el
     contexto o al volver a la ruta se vea la escena correcta y no la portada. Con WebGL vivo NO bajan
     nada (el motor ya baja la misma URL): antes del primer cuadro WebGL solo la de la escena visible,
     y 700 ms después de que WebGL se ve se quitan (display:none y sin src). Al perder el contexto o
     en modo CSS vuelven en el mismo cuadro (salen de la caché HTTP: misma URL que el motor). Las
     transformaciones de cámara solo se escriben en modo CSS. */
  let sync: { lo: number; hi: number; mS: number; camL: Cam; camH: Cam } | null = null;
  const syncLayers = (lo: number, hi: number, mS: number, camL: Cam, camH: Cam) => {
    sync = { lo, hi, mS, camL, camH };
    const css = mode === "css" || !glShown;
    const glVivo = mode === "gl" && !!motor?.ok;
    for (let j = 0; j < el.imgs.length; j++) {
      const im = el.imgs[j];
      const c = j === hi ? camH : camL;
      const o = j === lo ? 1 : j === hi ? mS : 0;
      const ro = Math.round(o * 1000) / 1000;
      if (im && !capasFuera) {
        // En modo CSS se precargan las vecinas; con WebGL vivo solo la visible antes del primer cuadro.
        const near = glVivo ? !glShown && j === lo : Math.abs(j - lo) <= 1 || j === hi;
        if (j > 0 && near) {
          const want = urlImg(SCENES[j].id, nivel);
          if (im.getAttribute("src") !== want) im.src = want;
        }
        if (ro !== layerO[j]) {
          layerO[j] = ro;
          im.style.opacity = String(ro);
        }
        if (ro > 0 && !quiet && mode === "css") {
          im.style.transform = `scale(${c.zoom.toFixed(4)}) translate3d(${(-c.pan[0] * 100).toFixed(3)}%,${(-c.pan[1] * 100).toFixed(3)}%,0)`;
        }
      }
      // respaldo DOM del título: mismas ventanas de u que en WebGL (y nunca dos a la vez)
      const t = el.decoT[j];
      // la escena de la que se salió de golpe apaga su título a su paso (nunca más rápido que MS.sal)
      const kf = cssFuera && cssFuera.j === j && j !== lo && j !== hi ? 1 - clamp((performance.now() - cssFuera.t0) / cssFuera.dur) : 0;
      const on = css && ((ro > 0 && (j === lo || j === hi)) || kf > 0);
      const e = S.eF[j];
      const sal = S.salF[j];
      const ta = on ? (quiet ? 0.9 * smooth(0, 1, e) * (1 - sal) : e > 0 ? 0.9 * (1 - sal) : 0) * (kf > 0 ? kf : 1) : 0;
      const to = Math.round(ta * 1000) / 1000;
      decoTA[j] = on ? (quiet ? to : to * visTitulo(e)) : 0;
      if (t && to !== decoO[j]) {
        decoO[j] = to;
        t.style.opacity = String(to);
      }
      if (t && to > 0) {
        // letra por letra: suben, se despliegan desde la línea base y pasan de borrosas a nítidas
        const ls = letras[j];
        const n = ls.length;
        const dl = 0.4 / Math.max(1, n - 1);
        for (let i = 0; i < n; i++) {
          const ei = quiet ? 1 : clamp((e - i * dl) / 0.6);
          const ee = easeOut(ei);
          const key = `${r3(ei)}`;
          if (key === letraK[j][i]) continue;
          letraK[j][i] = key;
          const s = ls[i].style;
          s.opacity = ei >= 1 ? "" : String(r3(ei));
          if (ee >= 1 || quiet) {
            s.transform = "";
            s.filter = "";
          } else {
            const q = 1 - ee;
            s.transform = `perspective(6em) translateY(${(q * 0.25).toFixed(3)}em) rotateX(${(q * 70).toFixed(1)}deg)`;
            s.filter = `blur(${(q * 6).toFixed(2)}px)`;
          }
        }
      }
      const mi = el.decoM[j];
      const mo = mi && css && (j === lo || j === hi) ? Math.round(ro * S.mgA[j] * 1000) / 1000 : 0;
      if (mi) {
        if (mo > 0 && !mi.getAttribute("src")) mi.src = SCENES[j].mongli!.src;
        if (mo !== decoMO[j]) {
          decoMO[j] = mo;
          mi.style.opacity = String(mo);
        }
      }
      // en modo CSS siguen a la cámara igual que la imagen (al volver WebGL no brincan); el título sale
      // creciendo un poco (hacia la cámara)
      if (mode === "css" && !quiet && (to > 0 || mo > 0)) {
        const k = c.zoom / Z0;
        if (t && to > 0) {
          const L = lugarRotulo(j);
          const tf = deco3(L.x, L.y, c, k, sal > 0 ? ` scale(${(1 + 0.12 * sal).toFixed(4)})` : "");
          if (tf !== decoTf[j]) t.style.transform = decoTf[j] = tf;
        }
        const mg = SCENES[j].mongli;
        if (mi && mg && mo > 0) {
          const ML = lugarMongli(j);
          const tf = deco3(ML.c[0], ML.c[1], c, k, mg.espejo ? " scaleX(-1)" : "");
          if (tf !== decoMf[j]) mi.style.transform = decoMf[j] = tf;
        }
      }
    }
  };
  let introNow = 0;
  /** Transformación del respaldo DOM para seguir a la cámara: el mismo zoom y paneo que la <img>. */
  const deco3 = (x: number, y: number, c: Cam, k: number, extra: string) => {
    const dx = (k - 1) * (x - 0.5) * vw - c.zoom * c.pan[0] * vw;
    const dy = (k - 1) * (y - 0.5) * vh - c.zoom * c.pan[1] * vh;
    return `translate(-50%,-50%) translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0) scale(${k.toFixed(4)})${extra}`;
  };
  /** Fundido desde lo que se veía (con sus capas tal como estaban). */
  let jumpTA = 0;
  let jumpSA = 0;
  let jumpShS = 0;
  const startJump = (from: string, cam: Cam, now: number, to: number) => {
    copyOver(jumpO, lastO);
    jumpTA = jumpO.tA;
    jumpSA = jumpO.sA;
    jumpShS = jumpO.shS;
    // el título que se va se apaga a su paso (MS.sal) y la imagen espera a que vaya en un 30 % antes
    // de disolverse: el título nunca se corta con la imagen
    const d0 = 0.7 * (jumpTA / TITULO_A) * MS.sal;
    jump = { from, fromJ: idx.get(from) ?? 0, tFrom: shownT, cam, t0: now, to, d0, dur: d0 + FUNDIDO_SALTO };
  };
  /** Mezcla de la imagen en un salto, a t ms de empezar. */
  const mezclaSalto = (t: number) => (jump ? ease(clamp((t - jump.d0) / FUNDIDO_SALTO)) : 1);
  /* Escena sostenida mientras llega la que toca: sus capas se desvanecen. */
  let holdT0 = 0;
  let holdTA = 0;
  let holdSA = 0;
  let holdShS = 0;
  let holdK = -1;
  /**
   * Mongli de una escena que ya no es la que toca (sostenida o en un salto): nunca más de lo que su
   * propia ventana permite en el scroll actual. Así, tras saltar a una tarjeta de dinero, desaparece
   * en ese mismo cuadro aunque la escena vieja siga en pantalla.
   */
  const capMongli = (o: Over, key: string, sA: number, shS: number, keep: number) => {
    const a = S.prohibida ? 0 : Math.min(sA * keep, obj[idx.get(key) ?? 0].mongli);
    o.sA = a;
    o.shS = sA > 0 ? (shS * a) / sA : 0;
  };

  /* ---------- render de un cuadro ---------- */
  const tick = (now: number) => {
    if (bajarDpr) {
      // antes de dibujar: el canvas se reasigna y este mismo cuadro lo vuelve a pintar
      bajarDpr = false;
      vdpr = 0;
      viewport();
    }
    // (≥ 0: onResize dibuja con performance.now() y el rAF siguiente puede traer un tiempo anterior)
    const dt = lastT ? Math.max(0, Math.min(100, now - lastT)) : 16.7;
    lastT = Math.max(lastT, now);
    granoCambio = false;
    if (motor) {
      // con movimiento reducido la semilla es fija
      const sem = quiet ? 0 : Math.floor(now / 150) & 3;
      if (sem !== motor.semilla) {
        motor.semilla = sem;
        granoCambio = true;
      }
    }
    if (stats) {
      stats.dts.push(dt);
      if (stats.dts.length > 3000) stats.dts.shift();
    }
    const y = window.scrollY;
    const ih = window.innerHeight;
    const k = quiet || !suave ? 1 : 1 - Math.pow(1 - SUAVE, dt / 16.667);
    const prevY = ySm;
    let snapped = false;
    if (!quiet && suave && Math.abs(y - ySm) > ih * SALTO) {
      ySm = y - Math.sign(y - ySm) * ih * RESTO;
      snapped = true;
    }
    ySm += (y - ySm) * k;
    if (Math.abs(y - ySm) < 0.25) ySm = y;
    const pk = 1 - Math.pow(1 - 0.06, dt / 16.667);
    pt[0] += (ptT[0] - pt[0]) * pk;
    pt[1] += (ptT[1] - pt[1]) * pk;
    /** Retraso del scroll suavizado (pantallas): > 0 avanzando. */
    const lag = (y - ySm) / Math.max(1, P);

    const s = sceneCoord(ySm, tops);
    const sRaw = sceneCoord(y, tops);
    if (document.documentElement.clientWidth === layoutW) {
      anchorS = sRaw;
      anchorSm = s;
    }
    const f = mezclaAt(ySm, tops, P, mix);

    // la portada entra sola una vez, cuando su título ya está listo
    if (introT0 < 0 && (mode === "css" ? !!family : !!motor?.titleReady(keyOf(0)))) introT0 = now;
    introNow = quiet ? 1 : introT0 < 0 ? 0 : clamp((now - introT0) / 1600);

    // objetivos de cada escena (del scroll suavizado)
    for (let j = 0; j < NS; j++) ritmo(j, uDe(j, ySm, tops), introNow, obj[j]);

    // barra de progreso
    const bs = Math.round(clamp(ySm / maxScroll) * 1000) / 1000;
    if (bs !== barS) {
      barS = bs;
      el.bar.style.transform = `scaleX(${bs})`;
    }

    // el escenario se apaga junto con el título de la última escena (el mono queda sobre fondo limpio)
    const so = r3(1 - smooth(NS - 1 + 0.8, NS - 1 + 0.98, s));
    if (so !== stageO) {
      stageO = so;
      el.stage.style.opacity = String(so);
      const vis = so > 0;
      if (vis !== stageVisible) {
        stageVisible = vis;
        el.stage.style.visibility = vis ? "" : "hidden";
        if (vis) dirty = true;
      }
    }

    /* escena mostrada: sigue al objetivo con piso de tiempo (y no deja ir a una escena mientras sus
       capas sigan a la vista); un salto largo se resuelve con una sola disolvencia desde lo que se veía */
    const xT = f.b !== f.a ? f.a + f.m : f.a;
    const glOn = mode === "gl" && !!motor;
    if (!glOn) jump = null;
    const D = pasoMezcla(M, xT, dt, snapped, piso, !!jump, lag, S, obj);
    if (D >= 0) {
      if (glOn && shownKey && shownCam && motor!.listoT(shownT) && shownKey !== keyOf(D)) startJump(shownKey, shownCam, now, D);
      else if (!glOn && domPrev >= 0 && domPrev !== D) {
        const v = visT(S.eF[domPrev], S.salF[domPrev]);
        cssFuera = { j: domPrev, t0: now, dur: Math.max(MS.tarjeta, v * MS.sal) };
      }
    }
    let lo = Math.min(NS - 1, Math.floor(M.xS + 1e-9));
    let mS = clamp(M.xS - lo);
    if (mS < 1e-4) mS = 0;
    let hi = mS > 0 && lo + 1 < NS ? lo + 1 : -1;
    if (hi < 0) mS = 0;
    /* posición en la cadena: sigue al scroll suavizado, sin salirse de las escenas que se muestran
       (así la selva nunca va por delante de sus títulos) */
    /* (con movimiento reducido la selva no hace zoom: cada escena se queda en su cuadro de parada y
       entre escenas solo se disuelve) */
    const quieta = (j: number) => Math.min(CADENA.n - 1 - 1e-3, PARADA[j] + 0.25);
    /* (si el tope cambia de golpe, porque empieza o termina una transición o el scroll brincó, la
       cámara alcanza su lugar rápido pero sin cortes; en un salto va directo: lo cubre la disolvencia) */
    const tAnt = tC;
    deslizando = false;
    const cadT = () => {
      const obj = quiet ? quieta(lo) : clamp(cadenaT(s), cadenaT(lo), cadenaT((hi >= 0 ? hi : lo) + 1));
      if (quiet || jump || tPrevC < 0 || Math.abs(obj - tAnt) < 0.12) return obj;
      deslizando = true;
      return tAnt + (obj - tAnt) * (1 - Math.pow(0.8, dt / 16.667));
    };
    tC = cadT();

    if (glOn) {
      const m = motor!;
      /* Escenas residentes: máx. 3, por prioridad: 1) lo que hay en pantalla, 2) el destino (lo y hi),
         3) la siguiente en la dirección del scroll y 4) la anterior si queda lugar. En un salto (o
         mientras se sostiene una escena) solo de dónde y a dónde: la vecina entra cuando el destino
         ya está listo. En la primera carga la vecina espera a un momento ocioso (no compite con el LCP). */
      if (lag > 0.002) dirS = 1;
      else if (lag < -0.002) dirS = -1;
      const enPantalla = jump ? jump.from : (held ?? shownKey);
      const kLo = keyOf(lo);
      const kHi = hi >= 0 ? keyOf(hi) : null;
      const js = lo + dirS;
      const ja = lo - dirS;
      const kSig = js >= 0 && js < NS ? keyOf(js) : null;
      const kAnt = ja >= 0 && ja < NS ? keyOf(ja) : null;
      if (!vecinaOk && !idleVecina && m.ready(kLo)) {
        idleVecina = ric(() => {
          vecinaOk = true;
          dirty = true;
          wake();
        });
      }
      const vecinas = vecinaOk && !jump && !held && m.listoT(tC);
      wl.length = 0;
      nCapas = 0;
      nCuadros = 0;
      /* cuadros de la cadena primero: los que están en pantalla (con su clave exacta: aunque sea un
         ancestro de respaldo o de la banda de antes de girar, no se borran hasta que llegue lo nuevo),
         el que toca, el que entra encajado y el anterior */
      const iC = Math.floor(tC);
      pedirK(m.drawnCad.ka);
      pedirK(m.drawnCad.kb);
      pedirC(iC);
      pedirC(iC + 1);
      if (quiet && hi >= 0) pedirC(Math.floor(quieta(hi)));
      pedirC(iC - 1);
      pedir(enPantalla);
      pedir(kLo);
      pedir(kHi);
      if (vecinas) {
        // precarga en la dirección del scroll (adelante dos: la cámara entra rápido)
        pedirC(iC + 2 * dirS);
        if (dirS > 0) pedirC(iC + 3);
        pedir(kSig);
        pedir(kAnt);
      }
      if (!mismos(wl, wPrev)) {
        copiar(wPrev, wl);
        m.want(wl.map(wantOf));
      }
      // títulos con textura: los de lo, hi y la siguiente (y el de lo que hay en pantalla, que se va)
      tl.length = 0;
      for (const k of wl) if (k === enPantalla || k === kLo || k === kHi || k === kSig) tl.push(k);
      if (!mismos(tl, tPrev)) {
        copiar(tPrev, tl);
        m.titulos(tl);
      }
      urg[0] = claveCuadro(iC, bandaDe(nivel));
      urg[1] = iC + 1 < CADENA.n ? claveCuadro(iC + 1, bandaDe(nivel)) : null;
      urg[2] = enPantalla;
      urg[3] = kLo;
      urg[4] = kHi;
      if (m.pump(now, urg)) dirty = true;
      // la escena que entra aún no llega: se muestra solo la otra y la mezcla espera (luego entra suave)
      const kl = keyOf(lo);
      const kh = hi >= 0 ? keyOf(hi) : null;
      if (kh && !m.ready(kh) && m.ready(kl)) {
        if (piso) M.xS = lo;
        hi = -1;
        mS = 0;
      } else if (kh && m.ready(kh) && !m.ready(kl)) {
        if (piso) M.xS = hi;
        lo = hi;
        hi = -1;
        mS = 0;
      }
      tC = cadT();
      // la selva que toca aún no llega: se sostiene lo último que se vio (sus capas se van a su paso)
      if (stageVisible && !m.listoT(tC) && shownKey && shownCam && m.listoT(shownT)) {
        if (held !== shownKey) {
          held = shownKey;
          holdT0 = now;
          holdTA = lastO.tA;
          holdSA = lastO.sA;
          holdShS = lastO.shS;
          holdK = -1;
        }
      }
    }
    const camL = camaraEscena(lo, ySm, tops, P, quiet);
    const camH = hi >= 0 ? camaraEscena(hi, ySm, tops, P, quiet) : camL;
    if (hi >= 0) paso(camL, camH, mS, quiet);

    /* qué escenas se dibujan en este cuadro (con sus capas y seguidores) y con cuánto peso */
    drawnNow.fill(0);
    fac.fill(0);
    if (stageVisible && (!glOn || (motor!.ready(keyOf(lo)) && motor!.listoT(tC)))) {
      drawnNow[lo] = 1;
      if (hi >= 0) drawnNow[hi] = 1;
    }
    let fuera = -1;
    let otroTit = 0;
    let pj = 1; // avance del fundido de la escena que se va
    if (jump) {
      const t = now - jump.t0;
      pj = clamp(t / jump.dur);
      fuera = jump.fromJ;
      fac[fuera] = 1 - pj;
      jumpO.tA = Math.max(0, jumpTA - (TITULO_A * t) / MS.sal);
      otroTit = (jumpO.tA / TITULO_A) * visTitulo(jumpO.tE);
    } else if (held && glOn) {
      const t = now - holdT0;
      fuera = idx.get(held) ?? -1;
      if (fuera >= 0) fac[fuera] = 1 - clamp(t / MS.tarjeta);
      lastO.tA = Math.max(0, holdTA - (TITULO_A * t) / MS.sal);
      otroTit = (lastO.tA / TITULO_A) * visTitulo(lastO.tE);
    } else if (cssFuera && !glOn) {
      const t = now - cssFuera.t0;
      if (t >= cssFuera.dur) cssFuera = null;
      else {
        pj = t / cssFuera.dur;
        fuera = cssFuera.j;
        fac[fuera] = 1 - pj;
        otroTit = visT(S.eF[fuera], S.salF[fuera]) * (1 - pj);
      }
    }
    if (drawnNow[lo] && lo !== fuera) fac[lo] = Math.min(1, 2 * (jump ? mezclaSalto(now - jump.t0) : fuera >= 0 ? ease(pj) : 1 - mS));
    if (hi >= 0 && drawnNow[hi]) fac[hi] = Math.min(1, 2 * mS);

    /* seguidores con límite de velocidad (seguidores.ts) */
    const vel = dt > 0 && yPrevReal >= 0 ? (1000 * (y - yPrevReal)) / dt / Math.max(1, P) : 0;
    yPrevReal = y;
    pasoSeg(S, { dt, piso, obj, drawn: drawnNow, fac, fuera, otroTit, lag, vel });
    let ok = S.conv;
    for (let j = 0; j < NS; j++) {
      const F = fol[j];
      F.e = S.eF[j];
      F.sal = S.salF[j];
      F.sheen = obj[j].sheen;
      F.vuelo = obj[j].vuelo;
      F.mk = obj[j].mk;
    }
    if (piso && !jump && !mezclaQuieta(M, xT)) ok = false;
    conv = ok;
    domPrev = hi >= 0 && mS > 0.5 ? hi : lo;

    // portada: el h1 y DESLIZA suben un poco y se apagan con el scroll
    const hs = obj[0].h1;
    const hk = `${r3(hs)}|${quiet ? 0 : Math.round(ih)}`;
    if (hk !== heroK) {
      heroK = hk;
      el.hero.style.opacity = hs > 0 ? String(r3(1 - hs)) : "";
      el.hero.style.transform = !quiet && hs > 0 ? `translate3d(0,${(-0.06 * ih * hs).toFixed(1)}px,0)` : "";
      el.hero.style.pointerEvents = hs >= 0.95 ? "none" : "";
      // portada apagada: DESLIZA deja de animarse (sin capa ni repintado)
      el.hero.toggleAttribute("data-off", hs >= 0.999);
    }

    // tarjetas: solo dependen de su p (0 antes, 1 plena, 2 ya salió) y del factor de su escena. Entran
    // desde abajo con un giro pequeño y una luz que barre su borde; salen subiendo y se apagan. En
    // movimiento reducido, solo la opacidad (mismas ventanas).
    for (let i = 0; i < NC; i++) {
      const c = el.cards[i];
      if (!c) continue;
      const p = S.pF[i];
      const ro = r3(S.cardA[i]);
      if (ro !== cardO[i]) {
        // Solo opacidad: con visibility:hidden los lectores de pantalla perdían las tarjetas. Apagadas
        // sueltan su backdrop-filter y su capa (data-off), así no pesan aunque estén en el viewport.
        c.style.opacity = String(ro);
        if ((ro <= 0) !== (cardO[i] <= 0) || cardO[i] < 0) c.toggleAttribute("data-off", ro <= 0);
        cardO[i] = ro;
        const pe = ro > 0.05;
        if (pe !== cardPE[i]) {
          cardPE[i] = pe;
          c.style.pointerEvents = pe ? "" : "none";
        }
      }
      if (quiet || ro <= 0) continue;
      const key = `${r3(p)}|${Math.round(ih)}|${vertical ? 1 : 0}`;
      if (key === cardK[i]) continue;
      cardK[i] = key;
      if (Math.abs(p - 1) < 1e-4) {
        c.style.transform = "";
        ponLuz(i, 50);
        continue;
      }
      const pos = CARDS[i].card.pos;
      const side = vertical ? 0 : pos === "izq" ? -1 : pos === "der" ? 1 : 0;
      let ty: number;
      let rx: number;
      let ry: number;
      let luz: number;
      if (p < 1) {
        const q = 1 - easeOut(p);
        ty = q * 0.12 * ih;
        rx = 8 * q;
        ry = side * 6 * q;
        luz = 10 + 40 * p;
      } else {
        const q = easeIn(p - 1);
        ty = -0.1 * ih * q;
        rx = -6 * q;
        ry = -side * 4 * q;
        luz = 50 + 40 * (p - 1);
      }
      c.style.transform = `perspective(1100px) translate3d(0,${ty.toFixed(1)}px,0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      ponLuz(i, luz);
    }

    // capas 3D (títulos y Mongli) de lo que se dibuja
    let anim = false;
    if (glOn) {
      const m = motor!;
      const asp = vw / Math.max(1, vh);
      const forma = formaNow();
      if (drawnNow[lo]) anim = poseCapas(oA, lo, fol[lo], S.mgA[lo], now, forma, asp, quiet, m.tAsp(keyOf(lo)));
      if (hi >= 0 && drawnNow[hi] && poseCapas(oB, hi, fol[hi], S.mgA[hi], now, forma, asp, quiet, m.tAsp(keyOf(hi)))) anim = true;
      // después del pump: una capa recién subida entra con un fundido y hay que seguir dibujando
      if (m.settling()) anim = true;

      if (stageVisible) {
        let drew = false;
        const ptr: [number, number] = quiet ? [0, 0] : [-pt[0] * PUNTERO, -pt[1] * PUNTERO];
        const kl = keyOf(lo);
        const kh = hi >= 0 ? keyOf(hi) : null;
        // velocidad de la cámara en la cadena (cuadros por cuadro de 60 Hz, suavizada): empuja lo cercano
        // (un salto largo o un brinco del scroll no es velocidad de cámara: no empuja)
        const dC = tPrevC >= 0 && dt > 0 && !jump && !snapped && Math.abs(tC - tPrevC) < 0.3 ? ((tC - tPrevC) * 16.667) / dt : 0;
        if (jump || snapped) velC = 0;
        tPrevC = tC;
        velC += (dC - velC) * (1 - Math.pow(0.88, dt / 16.667));
        if (Math.abs(velC) < 1e-4) velC = 0;
        const vel = quiet ? 0 : clamp(velC * 2.5, -0.16, 0.16);
        if (vel !== 0) anim = true;
        if (m.ready(kl) && m.listoT(tC)) {
          // (una escena cubre dos cuadros: soltar lo sostenido dentro de la misma escena también se disuelve)
          if (held && (held !== kl || Math.abs(tC - shownT) > 0.05) && m.listoT(shownT) && !jump && shownCam && piso) {
            // la escena sostenida sale con un salto, desde como se veía (sus capas ya a medio irse)
            capMongli(lastO, held, holdSA, holdShS, 1 - clamp((now - holdT0) / MS.mongli));
            startJump(held, shownCam, now, lo);
          }
          held = null;
          if (jump) {
            const p = (now - jump.t0) / jump.dur;
            if (p >= 1 || !m.listoT(jump.tFrom)) {
              // termina el fundido: seguimos desde lo mostrado y, si hay transición, entra suave
              jump = null;
              dirty = true;
            } else {
              // la escena de la que se sale lleva su título (a su paso, nunca más rápido que MS.sal) y
              // su Mongli solo si su ventana lo permite en el scroll actual
              jumpO.tA = Math.max(0, jumpTA - (TITULO_A * (now - jump.t0)) / MS.sal);
              capMongli(jumpO, jump.from, jumpSA, jumpShS, 1);
              const mj = mezclaSalto(now - jump.t0);
              drew = m.draw({ a: jump.from, b: kl, m: mj, ta: jump.tFrom, tb: tC, camA: jump.cam, camB: camL, ptr, oA: jumpO, oB: oA, ap: quiet ? 0 : Math.sin(Math.PI * mj) });
              dirty = true;
            }
          }
          if (!jump) {
            // ¿cambió algo de lo que se dibuja? (comparación numérica, sin armar cadenas)
            const qy = Math.round(ySm * 100);
            const qm = Math.round(mS * 1e4);
            const qx = Math.round(ptr[0] * 1e5);
            const qp = Math.round(ptr[1] * 1e5);
            const igual = kl === lastKl && kh === lastKh && qy === lastY && qm === lastM && qx === lastPx && qp === lastPy && tC === shownT;
            if (dirty || anim || !conv || granoCambio || !igual) {
              lastKl = kl;
              lastKh = kh;
              lastY = qy;
              lastM = qm;
              lastPx = qx;
              lastPy = qp;
              // en el camino continuo el enfoque solo respira un poco al pasar de escena
              const tQ = quiet && kh && hi >= 0 ? quieta(hi) : -1;
              drew = m.draw({ a: kl, b: kh, m: mS, ta: tC, tb: tQ >= 0 && m.listoT(tQ) ? tQ : null, vel, camA: camL, camB: camH, ptr, oA, oB, ap: quiet ? 0 : 0.45 * Math.sin(Math.PI * mS) });
              if (drew) {
                shownT = tC;
                const showB = kh && mS > 0.5;
                shownKey = showB ? kh : kl;
                shownCam = showB ? camH : camL;
                copyOver(lastO, showB ? oB : oA);
              }
            }
          }
        } else if (held && shownKey === held && m.listoT(shownT) && shownCam) {
          // la escena que toca aún no llega: sostenemos la última (nunca negro) y sus capas se van a su
          // paso (el título ya se apagó arriba, con MS.sal)
          const keepM = 1 - clamp((now - holdT0) / MS.mongli);
          capMongli(lastO, held, holdSA, holdShS, keepM);
          const hk2 = Math.round(lastO.tA * 1000) + (lastO.sA > 0 ? 2000 + Math.round(lastO.sA * 100) : 0);
          if (dirty || granoCambio || hk2 !== holdK) {
            holdK = hk2;
            drew = m.draw({ a: held, b: null, m: 0, ta: shownT, camA: shownCam, camB: shownCam, ptr, oA: lastO });
          }
          if (lastO.tA > 0 || keepM > 0) anim = true;
          if (stats) stats.held++;
        }
        if (drew) {
          dirty = false;
          if (!glShown) {
            glShown = true;
            el.root.dataset.cineModo = "gl";
            el.root.dataset.cineDibuja = "";
            el.canvas.setAttribute("data-on", "");
            window.clearTimeout(capasTimer);
            capasTimer = window.setTimeout(() => {
              capasTimer = 0;
              if (!alive || !glShown || mode !== "gl" || !motor?.ok) return;
              // WebGL ya se ve: las <img> se quitan del todo (sin capa ni bitmap decodificado)
              el.layers.style.display = "none";
              capasFuera = true;
              for (let j = 1; j < el.imgs.length; j++) {
                const im = el.imgs[j];
                // si sigue bajando se deja terminar (el motor la espera; no avisaría al quitarle el src)
                if (im && im.complete) im.removeAttribute("src");
                else if (im) {
                  const fin = () => {
                    im.removeEventListener("load", fin);
                    im.removeEventListener("error", fin);
                    if (capasFuera) im.removeAttribute("src");
                  };
                  im.addEventListener("load", fin);
                  im.addEventListener("error", fin);
                }
              }
              layerO.fill(-1);
            }, 700);
          }
          // táctil: si los cuadros CAROS (en plena disolvencia, con desenfoque y dos escenas) van lentos,
          // se baja la densidad una vez
          if (adapt && Math.abs(y - ySm) > 1 && (mS > 0 || !!jump)) {
            dtsMov.push(dt);
            if (dtsMov.length >= 30) {
              adapt = false;
              const med = [...dtsMov].sort((a, b) => a - b)[15];
              if (med > 24 && dprCap > 1.5) {
                dprCap = 1.5;
                bajarDpr = true;
                try {
                  window.sessionStorage.setItem("cine-dpr", "1.5");
                } catch {
                  /* sin sessionStorage */
                }
              }
            }
          }
          if (stats) {
            stats.draws++;
            if (stats.sampling) {
              const lum = m.sample();
              const avg = lum.reduce((a, b) => a + b, 0) / Math.max(1, lum.length);
              if (lum.length && (Math.max(...lum) < 3 || Math.min(...lum) > 252)) stats.blank++;
              if (lastLum >= 0) stats.maxJump = Math.max(stats.maxJump, Math.abs(avg - lastLum));
              lastLum = avg;
              stats.samples.push({ s: r3(s), lum });
            }
          }
        }
      } else if ((shownKey !== keyOf(lo) || shownT !== tC) && m.listoT(tC) && m.draw({ a: keyOf(lo), b: null, m: 0, ta: tC, camA: camL, camB: camL, ptr: [0, 0], oA })) {
        // Escenario oculto (final): se deja dibujada, una vez, la escena que toca. Si no, tras saltar
        // al final (tecla Fin) y subir, al reaparecer se disolvía desde una escena vieja (la portada).
        shownKey = keyOf(lo);
        shownCam = camL;
        shownT = tC;
        copyOver(lastO, oA);
        held = null;
        jump = null;
      }
    }
    syncLayers(lo, hi, mS, camL, camH);
    // con el escenario oculto (final) o en modo CSS ya se atendió lo pendiente: si no, `dirty` se
    // quedaba en true y el bucle no se dormía nunca
    if (!(mode === "gl" && motor && stageVisible)) dirty = false;

    drawDust(now, dt, clamp((ySm - prevY) / Math.max(1, ih), -0.02, 0.02), stageO, mS);

    if (stats) {
      stats.mode = mode;
      stats.dpr = vdpr;
      stats.nivel = nivel;
      stats.rafs = rafs;
      stats.residentes = wPrev;
      stats.titulos = tPrev;
      stats.state = { s: r3(s), a: f.a, b: f.b, m: r3(f.m), mShown: r3(mS), lo, hi, x: r3(M.xS), trinquete: M.trinquete, stageO, shownKey, held, jump: !!jump, vw, vh, vertical, reallocs: motor?.reallocs ?? 0, intro: r3(introNow) };
      // capas que de verdad se ven: en WebGL, lo que recibió el shader en el último cuadro dibujado
      // (escena sostenida o de salto incluida, con su fundido de carga); en modo CSS, el respaldo DOM
      const capa = (j: number, tA: number, sA: number, mx: number): CapaStats => ({
        escena: SCENES[j].id,
        titulo: SCENES[j].rotulo.palabra,
        tA: r3(tA),
        mongli: SCENES[j].mongli?.src ?? null,
        sA: r3(sA),
        mezcla: r3(mx),
      });
      const cs: CapaStats[] = [];
      if (mode === "gl" && motor) {
        if (motor.drawnA) cs.push(capa(idx.get(motor.drawnA) ?? 0, motor.efectivo[0], motor.efectivo[1], 1 - motor.drawnM));
        if (motor.drawnB) cs.push(capa(idx.get(motor.drawnB) ?? 0, motor.efectivo[2], motor.efectivo[3], motor.drawnM));
      } else {
        for (let j = 0; j < SCENES.length; j++) {
          const tA = decoTA[j];
          const sA = Math.max(0, decoMO[j] ?? 0);
          if (tA > 0 || sA > 0) cs.push(capa(j, tA, sA, Math.max(0, layerO[j])));
        }
      }
      stats.capas = cs;
      stats.objetivo = { a: SCENES[f.a].id, b: SCENES[f.b].id, m: r3(f.m) };
      const jd = Math.min(NS - 1, Math.floor(s));
      const ud = s - jd;
      stats.ritmo = { j: jd, u: r3(ud) };
      stats.fase = faseDe(jd, ud);
      stats.objetivos = obj.map((o) => ({ e: r3(o.e), sal: r3(o.sal), sheen: r3(o.sheen), mongli: r3(o.mongli), tarjetas: o.tarjetas.map(r3) }));
      const c0 = Math.max(0, PRIMERA[jd]);
      stats.seguidores = {
        e: r3(S.eF[jd]),
        sal: r3(S.salF[jd]),
        mongli: r3(S.mgA[jd]),
        tarjetas: PRIMERA[jd] < 0 ? [] : SCENES[jd].tarjetas.map((_, q) => r3(S.pF[c0 + q])),
        mShown: r3(mS),
        x: r3(M.xS),
      };
      stats.tarjetas = Array.from(S.cardA, r3);
      stats.estable = conv && Math.abs(y - ySm) < 0.25 && !jump && !held && !cssFuera && !(motor?.pending() ?? false) && !(motor?.settling() ?? false);
      stats.pantalla = Math.round(P * 100) / 100;
      stats.tops = tops.map((t) => Math.round(t));
    }

    return Math.abs(y - ySm) > 0.25 || anim || deslizando || !conv || !!jump || !!cssFuera || Math.abs(ptT[0] - pt[0]) + Math.abs(ptT[1] - pt[1]) > 0.002 || (motor?.porSubir() ?? false);
  };

  /* ---------- bucle ---------- */
  /* Quieto (nada se mueve ni falta subir): con el escenario visible el bucle baja a 30 Hz y solo
     mueve el polvo (y redibuja WebGL cuando cambia la semilla del grano, ≤ 7 por segundo). Con el
     escenario apagado (el final) o con movimiento reducido, duerme: lo despiertan el scroll, el
     tamaño, el puntero o algo que terminó de cargar. */
  let raf = 0;
  let idleT = 0;
  let rafs = 0;
  let inView = true;
  /* Fuera de vista el bucle duerme, salvo que quede algo a medias (un salto o una escena por cargar o
     subir): así, tras saltar al final (tecla Fin), la escena que toca queda dibujada antes de dormir y
     al subir no se disuelve desde una vieja. */
  const deuda = () => !!jump || (motor?.porSubir() ?? false) || (motor?.pending() ?? false);
  const canRun = () => alive && !document.hidden && (inView || deuda());
  const loop = (now: number) => {
    raf = 0;
    if (!canRun()) return;
    rafs++;
    const busy = tick(now);
    if (busy || dirty) raf = requestAnimationFrame(loop);
    else if (!quiet && stageO > 0.01 && !!dctx) {
      const espera = Math.max(0, 1000 / 30 - (performance.now() - now));
      idleT = window.setTimeout(() => {
        idleT = 0;
        if (!raf && canRun()) raf = requestAnimationFrame(loop);
      }, espera);
    } else lastT = 0;
  };
  function wake() {
    if (idleT) {
      window.clearTimeout(idleT);
      idleT = 0;
    }
    if (!raf && canRun()) raf = requestAnimationFrame(loop);
  }
  const sleep = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (idleT) window.clearTimeout(idleT);
    idleT = 0;
    lastT = 0;
  };

  const onScroll = () => {
    // Fuera de vista (pie de página) el bucle duerme. Al volver de golpe (Inicio, menú) el aviso del
    // IntersectionObserver llega uno o dos cuadros tarde y se veía un cuadro negro con el escenario
    // apagado: se comprueba aquí mismo para dibujar en este cuadro.
    if (!inView) {
      const r = el.root.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) enterView();
    }
    wake();
  };
  const onResize = () => {
    const changed = viewport();
    measure();

    // Si el canvas se reasignó, se dibuja YA (mismo evento): nunca se ve borrado.
    if (changed && canRun()) tick(performance.now());
    wake();
  };
  const onVis = () => (document.hidden ? sleep() : (dirty = true, wake()));

  function enterView() {
    inView = true;
    el.fx.style.visibility = "";
    ySm = window.scrollY;
    dirty = true;
  }
  const io = new IntersectionObserver((es) => {
    const vis = es[es.length - 1].isIntersecting;
    if (vis === inView) return;
    if (vis) {
      enterView();
      wake();
    } else {
      inView = false;
      el.fx.style.visibility = "hidden";
      if (!deuda()) sleep();
    }
  });
  io.observe(el.root);
  const ro = new ResizeObserver(() => {
    measure();
    wake();
  });
  ro.observe(el.root);

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVis);
  if (!quiet) {
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("deviceorientation", onTilt);
  }

  viewport();
  measure();
  tick(performance.now());
  wake();

  return () => {
    alive = false;
    sleep();
    io.disconnect();
    ro.disconnect();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("deviceorientation", onTilt);
    motor?.dispose();
    probe.remove();
    window.clearTimeout(fontTimer);
    window.clearTimeout(capasTimer);
    if (idleVecina) {
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleVecina - 1);
      else window.clearTimeout(idleVecina - 1);
    }
    if (stats) delete (window as unknown as { __cine?: Stats }).__cine;
  };
}
