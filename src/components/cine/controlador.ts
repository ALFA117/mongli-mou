/* Controlador del recorrido: UN solo bucle requestAnimationFrame que lee el scroll, lo suaviza y,
   con ese mismo valor, mueve la cámara del canvas fijo, las tarjetas, la barra de progreso y el
   polvo de luciérnagas. Así imagen y textos nunca se desfasan.
   - El bucle se detiene si el recorrido no está en pantalla o la pestaña está oculta.
   - El canvas tiene alto estable (lvh o el máximo visto) y solo se reasigna si cambia el ancho
     (u orientación): la barra de direcciones del celular no lo borra ni lo hace parpadear.
   - Sin WebGL (o si se pierde el contexto) las escenas se ven con <img> + disolvencia por CSS. */

import { cardAt, clamp, frameAt, sceneAt, slideCoord, slideY, smooth, type Cam } from "./camara";
import { DIR, SCENES } from "./escenas";
import { Motor, type Want } from "./motor";

export type Els = {
  root: HTMLElement;
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  layers: HTMLElement;
  imgs: HTMLImageElement[];
  dust: HTMLCanvasElement;
  fx: HTMLElement;
  bar: HTMLElement;
  slides: HTMLElement[];
  cards: HTMLElement[];
  finale: HTMLElement;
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
};

const SUAVE = 0.12; // amortiguación del scroll por cuadro (a 60 fps)
const PUNTERO = 0.016; // fuerza del paralaje por puntero (desplazamiento máx. ~0.009)
const FUNDIDO_SALTO = 450; // ms de disolvencia si una escena llega tarde tras un salto
/* Salto de scroll (Inicio/Fin, arrastrar la barra, un "fling" muy rápido): si el valor suavizado
   queda a más de SALTO pantallas del real, no recorremos todas las escenas intermedias (se veía
   un parpadeo de 4–5 imágenes en medio segundo, con la tarjeta equivocada): lo acercamos a
   RESTO pantallas del destino y pasamos con una sola disolvencia desde lo que se veía. */
const SALTO = 1;
const RESTO = 0.15;

const ease = (t: number) => t * t * (3 - 2 * t);

export function iniciar(el: Els): () => void {
  const qs = new URLSearchParams(window.location.search);
  const test = qs.get("cine") === "prueba";
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches || (test && qs.get("movimiento") === "reducido");
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const forceCss = test && qs.get("webgl") === "no";

  let alive = true;
  let mode: "gl" | "css" = "css";
  let glShown = false;
  let motor: Motor | null = null;
  const showCss = () => {
    mode = "css";
    glShown = false;
    // Las <img> ya están sincronizadas con la escena (ver syncLayers): el canvas perdido se quita
    // sin fundido para no mostrar su búfer vacío (negro) mientras se desvanece.
    el.canvas.style.transition = "none";
    el.canvas.removeAttribute("data-on");
    void el.canvas.offsetWidth;
    el.canvas.style.transition = "";
    el.layers.style.visibility = "";
  };
  if (!forceCss) {
    motor = new Motor(el.canvas, {
      preserve: test,
      onLost: showCss,
      onRestored: () => {
        mode = "gl";
        dirty = true;
        wake();
      },
    });
    if (motor.ok) mode = "gl";
    else if (!motor.waiting) {
      motor.dispose();
      motor = null;
    }
  }
  // Al volver a la ruta (<Activity>) el canvas conserva su último cuadro y las <img> pueden seguir
  // ocultas: se muestran (sincronizadas) debajo hasta que WebGL vuelva a dibujar.
  el.layers.style.visibility = "";
  if (mode === "css") el.canvas.removeAttribute("data-on");
  el.root.dataset.cineModo = mode;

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
  const dctx = el.dust.getContext("2d");
  const dustDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  /** true si se reasignó el canvas. */
  const viewport = () => {
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = Math.round(Math.max(window.innerHeight, probe.getBoundingClientRect().height));
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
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
    vertical = vw < vh;
    motor?.resize(Math.round(vw * dpr), Math.round(vh * dpr));
    el.dust.width = Math.round(vw * dustDpr);
    el.dust.height = Math.round(vh * dustDpr);
    dirty = true;
    return true;
  };

  /* ---------- medidas del documento (solo cambian si cambia el layout) ---------- */
  let tops: number[] = [];
  let finaleTop = 0;
  let maxScroll = 1;
  let layoutW = 0; // ancho del documento con el que se midieron los tops
  let anchorS = -1; // posición (en diapositivas) real y suavizada del último cuadro con ese ancho
  let anchorSm = -1;
  const measure = () => {
    const w = document.documentElement.clientWidth;
    const y = window.scrollY;
    tops = el.slides.map((s) => s.getBoundingClientRect().top + y);
    // Al girar el teléfono (o cambiar el ancho) las diapositivas cambian de alto: sin esto el mismo
    // scrollY caía en otra escena (de la tarjeta 3 a la mitad de la 6). Se vuelve al mismo punto.
    if (layoutW && w !== layoutW && anchorS >= 0) {
      const target = Math.round(slideY(anchorS, tops));
      if (Math.abs(target - y) > 1) window.scrollTo({ top: target, behavior: "instant" });
      ySm = slideY(anchorSm, tops);
    }
    layoutW = w;
    finaleTop = el.finale.getBoundingClientRect().top + y;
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
  let dustClear = false;
  const drawDust = (now: number, dv: number, o: number) => {
    if (!dctx || quiet) return;
    const W = el.dust.width;
    const H = el.dust.height;
    if (o <= 0.01) {
      if (!dustClear) dctx.clearRect(0, 0, W, H);
      dustClear = true;
      return;
    }
    dustClear = false;
    dctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.y -= 0.0004 * p.v + dv * p.z * 0.6;
      p.x += Math.sin(now / 3000 + p.z * 9) * 0.0002;
      if (p.y < -0.02) p.y = 1.02;
      if (p.y > 1.02) p.y = -0.02;
      const glow = (0.1 + p.z * 0.35 * (0.6 + 0.4 * Math.sin(now / 700 + p.z * 20))) * o;
      dctx.beginPath();
      dctx.arc(p.x * W, p.y * H, (0.7 + p.z * 1.9) * dustDpr, 0, 7);
      dctx.fillStyle = `rgba(255,214,90,${glow})`;
      dctx.fill();
    }
  };

  /* ---------- estado ---------- */
  let ySm = window.scrollY;
  let lastT = 0;
  let dirty = true;
  let lastSig = "";
  let wantSig = "";
  let shownKey: string | null = null; // última escena dibujada a pantalla completa
  let shownCam: Cam | null = null;
  let held: string | null = null; // escena que se sostiene mientras llega la que toca
  let jump: { from: string; cam: Cam; t0: number } | null = null;
  let mShown = 0;
  let catchUp = false;
  let pairSig = "";
  let stageO = -1;
  let stageVisible = true;
  const cardO = el.cards.map(() => -1);
  const cardY = el.cards.map(() => NaN);
  const layerO = el.imgs.map(() => -1);
  let barS = -1;

  const keyOf = (j: number) => `${SCENES[j].id}${vertical ? "_m" : ""}`;
  const wantOf = (key: string): Want => ({ key, img: `${DIR}/${key}.webp`, dep: `${DIR}/${key}_depth.png` });

  const stats: Stats | null = test
    ? { mode, dts: [], sampling: false, samples: [], blank: 0, maxJump: 0, draws: 0, held: 0, reallocs: () => motor?.reallocs ?? 0, state: {} }
    : null;
  let lastLum = -1;
  if (stats) (window as unknown as { __cine?: Stats }).__cine = stats;

  /* <img> de respaldo: siempre sincronizadas con la escena (aunque WebGL esté al frente y las tape),
     para que al cargar a media página, al perder el contexto o al volver a la ruta se vea la escena
     correcta y no la portada. Las transformaciones de cámara solo se escriben en modo CSS. */
  const syncLayers = (f: ReturnType<typeof frameAt>) => {
    for (let j = 0; j < el.imgs.length; j++) {
      const im = el.imgs[j];
      // En modo CSS se precargan las vecinas; con WebGL al frente basta la escena visible (respaldo).
      const near = mode === "css" ? Math.abs(j - f.a) <= 1 || j === f.b : j === f.a || (j === f.b && f.m > 0);
      if (j > 0 && near) {
        const want = `${DIR}/${keyOf(j)}.webp`;
        if (im.getAttribute("src") !== want) im.src = want;
      }
      const o = j === f.a ? 1 : j === f.b ? f.m : 0;
      const ro = Math.round(o * 1000) / 1000;
      if (ro !== layerO[j]) {
        layerO[j] = ro;
        im.style.opacity = String(ro);
      }
      if (ro > 0 && !quiet && mode === "css") {
        const c = j === f.a ? f.camA : f.camB;
        im.style.transform = `scale(${c.zoom.toFixed(4)}) translate3d(${(-c.pan[0] * 100).toFixed(3)}%,${(-c.pan[1] * 100).toFixed(3)}%,0)`;
      }
    }
  };

  /* ---------- render de un cuadro ---------- */
  const tick = (now: number) => {
    const dt = lastT ? Math.min(100, now - lastT) : 16.7;
    lastT = now;
    if (stats) {
      stats.dts.push(dt);
      if (stats.dts.length > 3000) stats.dts.shift();
    }
    const y = window.scrollY;
    const ih = window.innerHeight;
    const k = quiet ? 1 : 1 - Math.pow(1 - SUAVE, dt / 16.667);
    const prevY = ySm;
    let snapped = false;
    if (!quiet && Math.abs(y - ySm) > ih * SALTO) {
      ySm = y - Math.sign(y - ySm) * ih * RESTO;
      snapped = true;
    }
    ySm += (y - ySm) * k;
    if (Math.abs(y - ySm) < 0.25) ySm = y;
    const pk = 1 - Math.pow(1 - 0.06, dt / 16.667);
    pt[0] += (ptT[0] - pt[0]) * pk;
    pt[1] += (ptT[1] - pt[1]) * pk;

    const s = slideCoord(ySm, tops);
    const sRaw = slideCoord(y, tops);
    if (document.documentElement.clientWidth === layoutW) {
      anchorS = sRaw;
      anchorSm = s;
    }
    const f = frameAt(s, quiet);

    // barra de progreso
    const bs = Math.round((clamp(ySm / maxScroll) * 1000)) / 1000;
    if (bs !== barS) {
      barS = bs;
      el.bar.style.transform = `scaleX(${bs})`;
    }

    // el escenario se desvanece antes del final (el mono queda sobre fondo limpio)
    const so = Math.round(smooth(0.15 * ih, 0.85 * ih, finaleTop - ySm) * 1000) / 1000;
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

    // tarjetas: mismo valor suavizado que la imagen
    for (let i = 0; i < el.cards.length; i++) {
      const c = el.cards[i];
      if (!c) continue;
      const { o, dy } = cardAt(s, i, quiet);
      const ro = Math.round(o * 1000) / 1000;
      const ry = Math.round(dy * 10) / 10;
      if (ro !== cardO[i]) {
        // Solo opacidad: con visibility:hidden los lectores de pantalla perdían el h1 y las tarjetas.
        c.style.opacity = String(ro);
        cardO[i] = ro;
      }
      if (ry !== cardY[i] && ro > 0) {
        c.style.transform = ry ? `translate3d(0,${ry}px,0)` : "";
        cardY[i] = ry;
      }
    }

    // escenas
    const ka = keyOf(f.a);
    const kb = f.b !== f.a ? keyOf(f.b) : null;
    if (mode === "gl" && motor) {
      const ws = [ka, kb, keyOf(sceneAt(sRaw)), f.a + 1 < SCENES.length ? keyOf(f.a + 1) : null, f.a > 0 ? keyOf(f.a - 1) : null, shownKey, held, jump?.from ?? null];
      const list = [...new Set(ws.filter((x): x is string => !!x))];
      const sig = list.join(",");
      if (sig !== wantSig) {
        wantSig = sig;
        motor.want(list.map(wantOf));
      }
      if (motor.pump()) dirty = true;

      if (stageVisible) {
        let drew = false;
        const ptr: [number, number] = quiet ? [0, 0] : [-pt[0] * PUNTERO, -pt[1] * PUNTERO];
        if (motor.ready(ka)) {
          if (snapped && !jump && !held && shownKey && shownCam && motor.ready(shownKey)) {
            jump = { from: shownKey, cam: shownCam, t0: now };
          }
          if (held && held !== ka && motor.ready(held) && !jump && shownCam) jump = { from: held, cam: shownCam, t0: now };
          held = null;
          const pair = `${ka}|${kb}`;
          const bReady = !!kb && motor.ready(kb);
          if (!jump) {
            if (pair !== pairSig) {
              pairSig = pair;
              mShown = bReady ? f.m : 0;
              catchUp = !bReady && f.m > 0;
              // continuidad: si lo que se veía no es lo que domina ahora, disolvemos (nunca un salto)
              const dom = kb && mShown > 0.5 ? kb : ka;
              if (shownKey && shownCam && shownKey !== dom && motor.ready(shownKey)) {
                jump = { from: shownKey, cam: shownCam, t0: now };
              }
            } else if (!bReady) {
              mShown = 0;
              catchUp = f.m > 0;
            } else if (catchUp) {
              // B llegó tarde: entra con disolvencia hasta alcanzar al scroll
              const step = quiet ? 1 : dt / 350;
              mShown += clamp(f.m - mShown, -step, step);
              if (Math.abs(f.m - mShown) < 0.01) catchUp = false;
            } else mShown = f.m;
          }
          if (jump) {
            const p = (now - jump.t0) / FUNDIDO_SALTO;
            if (p >= 1 || !motor.ready(jump.from)) {
              // termina el fundido: seguimos desde ka y, si hay transición en curso, B entra suave
              jump = null;
              pairSig = pair;
              shownKey = ka;
              shownCam = f.camA;
              mShown = 0;
              catchUp = !!kb && f.m > 0;
              dirty = true;
            } else {
              drew = motor.draw({ a: jump.from, b: ka, m: ease(p), camA: jump.cam, camB: f.camA, ptr });
              dirty = true;
            }
          }
          if (!jump) {
            const sig = `${ka}|${kb}|${s.toFixed(4)}|${mShown.toFixed(4)}|${ptr[0].toFixed(5)}|${ptr[1].toFixed(5)}`;
            if (dirty || sig !== lastSig) {
              lastSig = sig;
              drew = motor.draw({ a: ka, b: kb, m: mShown, camA: f.camA, camB: f.camB, ptr });
              if (drew) {
                const showB = kb && mShown > 0.5;
                shownKey = showB ? kb : ka;
                shownCam = showB ? f.camB : f.camA;
              }
            }
          }
        } else if (shownKey && motor.ready(shownKey) && shownCam) {
          // la escena que toca aún no llega: sostenemos la última (nunca negro)
          held = shownKey;
          if (dirty) drew = motor.draw({ a: shownKey, b: null, m: 0, camA: shownCam, camB: shownCam, ptr });
          if (stats) stats.held++;
        }
        if (drew) {
          dirty = false;
          if (!glShown) {
            glShown = true;
            el.canvas.setAttribute("data-on", "");
            window.setTimeout(() => {
              if (alive && glShown) el.layers.style.visibility = "hidden";
            }, 700);
          }
          if (stats) {
            stats.draws++;
            if (stats.sampling) {
              const lum = motor.sample();
              const avg = lum.reduce((a, b) => a + b, 0) / Math.max(1, lum.length);
              if (lum.length && (Math.max(...lum) < 3 || Math.min(...lum) > 252)) stats.blank++;
              if (lastLum >= 0) stats.maxJump = Math.max(stats.maxJump, Math.abs(avg - lastLum));
              lastLum = avg;
              stats.samples.push({ s: Math.round(s * 1000) / 1000, lum });
            }
          }
        }
      } else if (shownKey !== ka && motor.ready(ka) && motor.draw({ a: ka, b: null, m: 0, camA: f.camA, camB: f.camA, ptr: [0, 0] })) {
        // Escenario oculto (final): se deja dibujada, una vez, la escena que toca. Si no, tras saltar
        // al final (tecla Fin) y subir, al reaparecer se disolvía desde una escena vieja (la portada).
        shownKey = ka;
        shownCam = f.camA;
        held = null;
        jump = null;
        pairSig = "";
      }
    }
    syncLayers(f);

    drawDust(now, clamp((ySm - prevY) / Math.max(1, ih), -0.02, 0.02), stageO);

    if (stats) {
      stats.mode = mode;
      stats.state = { s: Math.round(s * 1000) / 1000, a: f.a, b: f.b, m: Math.round(f.m * 1000) / 1000, mShown: Math.round(mShown * 1000) / 1000, stageO, shownKey, held, jump: !!jump, vw, vh, vertical, reallocs: motor?.reallocs ?? 0 };
    }

    return Math.abs(y - ySm) > 0.25 || !!jump || Math.abs(ptT[0] - pt[0]) + Math.abs(ptT[1] - pt[1]) > 0.002 || (motor?.pending() ?? false);
  };

  /* ---------- bucle ---------- */
  let raf = 0;
  let inView = true;
  const canRun = () => alive && inView && !document.hidden;
  const loop = (now: number) => {
    raf = 0;
    if (!canRun()) return;
    const busy = tick(now);
    // con polvo animado seguimos; en movimiento reducido (sin polvo) dormimos al quedar quietos
    if (busy || !quiet || dirty) raf = requestAnimationFrame(loop);
    else lastT = 0;
  };
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(loop);
  }
  const sleep = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastT = 0;
  };

  const onScroll = () => wake();
  const onResize = () => {
    const changed = viewport();
    measure();

    // Si el canvas se reasignó, se dibuja YA (mismo evento): nunca se ve borrado.
    if (changed && canRun()) tick(performance.now());
    wake();
  };
  const onVis = () => (document.hidden ? sleep() : (dirty = true, wake()));

  const io = new IntersectionObserver((es) => {
    inView = es[0].isIntersecting;
    el.fx.style.visibility = inView ? "" : "hidden";
    if (inView) {
      ySm = window.scrollY;
      dirty = true;
      wake();
    } else sleep();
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
    if (stats) delete (window as unknown as { __cine?: Stats }).__cine;
  };
}
