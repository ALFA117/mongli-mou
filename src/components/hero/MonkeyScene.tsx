"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MonkeyMark } from "@/components/brand/Logo";

/* Mongli en 3D: una cabeza de mono propia, hecha con primitivas (no es un modelo de terceros),
   con acabado de juguete de vinil: luz de estudio con reflejos de ambiente (RoomEnvironment),
   sombra suave en el piso, ojos con iris y doble brillo, cejas que se mueven al parpadear.
   Sigue al puntero (o mira alrededor solo si nadie lo mueve) y lo orbitan bananas que son los
   pagos viajando por la red. La cámara se ajusta al tamaño del lienzo para que nada se corte.
   Carga liviana: el renderer se crea en un momento ocioso, los shaders se compilan sin bloquear
   (compileAsync) y el isotipo se queda hasta el primer cuadro. Cada montaje crea SU canvas y al
   desmontar (también al ocultar la ruta con <Activity>) se pierde el contexto y se quita el canvas:
   la GPU suelta el búfer con MSAA. */

function css(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function bananaGeometry(scale = 1) {
  // Curva de banana + radio que se adelgaza hacia las puntas, con cinco aristas suaves.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.9, 0.35, 0),
    new THREE.Vector3(-0.45, -0.12, 0.05),
    new THREE.Vector3(0.1, -0.28, 0),
    new THREE.Vector3(0.6, -0.1, -0.05),
    new THREE.Vector3(0.95, 0.32, 0),
  ]);
  const segs = 56;
  const radial = 20;
  const geo = new THREE.TubeGeometry(curve, segs, 0.25, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const center = curve.getPointAt(t);
    const taper = Math.pow(Math.sin(Math.PI * Math.min(Math.max(t, 0.02), 0.98)), 0.55);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      const ang = (j / radial) * Math.PI * 2;
      const ridge = 1 - 0.06 * Math.pow(Math.abs(Math.cos(ang * 2.5)), 6); // aristas de la cáscara
      p.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(taper * ridge);
      p.add(center);
      pos.setXYZ(idx, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  geo.scale(scale, scale, scale);
  return { geo, curve };
}

/** Sombra de contacto: un disco con degradado radial (sin mapas de sombra, barato en celular). */
function contactShadow() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(0.45, "rgba(0,0,0,0.22)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), mat);
  mesh.rotation.x = -Math.PI / 2;
  return { mesh, mat, tex };
}

/* Medio ancho y medio alto que deben caber completos en el cuadro (órbita + largo de la banana
   a los lados; mechón arriba y sombra abajo). */
const FIT_X = 3.35;
const FIT_Y = 2.1;
const FOV = 34;

/** requestIdleCallback con tope (respaldo: setTimeout). */
function ocioso(f: () => void, timeout: number): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(f, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(f, 1);
  return () => window.clearTimeout(id);
}

export default function MonkeyScene({ bananas = 3, marca = "size-40 opacity-90" }: { bananas?: number; marca?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    let fin: (() => void) | null = null;
    const cancelar = ocioso(() => {
      fin = montar(host, bananas, () => setListo(true));
    }, 600);
    return () => {
      cancelar();
      fin?.();
      setListo(false);
    };
  }, [bananas]);

  return (
    <div ref={box} aria-hidden className="relative size-full">
      {!listo && (
        <div className="absolute inset-0 grid place-items-center">
          <MonkeyMark className={marca} />
        </div>
      )}
    </div>
  );
}

/** Monta la escena en un canvas propio dentro de `host`, en pasos cortos (cada uno en un momento
    ocioso: renderer, entorno PMREM, escena y bucle) para no hacer una tarea larga. Devuelve la limpieza. */
function montar(host: HTMLElement, bananas: number, alPrimerCuadro: () => void): () => void {
  let vivo = true;
  let cancelar: (() => void) | null = null;
  /** Limpieza de lo que ya se creó (crece con cada paso). */
  let limpiar: (() => void) | null = null;
  const luego = (f: () => void) => {
    cancelar = ocioso(() => {
      cancelar = null;
      if (vivo) f();
    }, 600);
  };
  {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 block size-full";

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch {
      return () => {}; // sin WebGL: se queda el isotipo de respaldo
    }
    host.appendChild(canvas);
    // suelta el contexto (y su búfer con MSAA) ya, sin esperar al recolector, y quita el canvas
    const soltar = () => {
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
    limpiar = soltar;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // tope de 2 también en escritorio: más no se nota y cuesta GPU
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    luego(() => {
      const scene = new THREE.Scene();
      // Reflejos de estudio: hacen que el vinil se vea como juguete real y no como plástico plano.
      // Del generador solo se conserva el mapa resultante: el generador y la sala se liberan ya (mismo aspecto).
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      const envRT = pmrem.fromScene(room, 0.04);
      const envTex = envRT.texture;
      pmrem.dispose();
      room.dispose();
      scene.environment = envTex;
      scene.environmentIntensity = 0.32;
      limpiar = () => {
        envRT.dispose();
        soltar();
      };

      luego(() => {
        const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
        camera.position.set(0, 0.15, 10);

        // Luces de estudio
        scene.add(new THREE.HemisphereLight(0xfff4dd, 0x1c2a1e, 0.7));
        const key = new THREE.DirectionalLight(0xffffff, 2.0);
        key.position.set(3, 4, 5);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0xffd23f, 2.2);
        rim.position.set(-4, 2.5, -3);
        scene.add(rim);
        const rim2 = new THREE.DirectionalLight(0x9be7b0, 0.8);
        rim2.position.set(4, 0.5, -4);
        scene.add(rim2);
        const fill = new THREE.PointLight(0xffe2b8, 3, 12);
        fill.position.set(-3, -2, 3);
        scene.add(fill);

        const vinyl = (color: string, rough = 0.36, coat = 0.7) =>
          new THREE.MeshPhysicalMaterial({
            color,
            roughness: rough,
            clearcoat: coat,
            clearcoatRoughness: 0.22,
            sheen: 0.4,
            sheenRoughness: 0.6,
            sheenColor: new THREE.Color("#ffcf9a"),
          });

        const furMat = vinyl("#6e3f22", 0.42);
        const furDarkMat = vinyl("#4a2b17", 0.45);
        const skinMat = vinyl("#f3d9b1", 0.5, 0.45);
        const innerEarMat = vinyl("#e9b98f", 0.55, 0.3);
        const eyeMat = new THREE.MeshPhysicalMaterial({ color: "#14110d", roughness: 0.06, clearcoat: 1 });
        const irisMat = new THREE.MeshPhysicalMaterial({ color: "#4a2a12", roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.85 });
        const shineMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
        const noseMat = vinyl("#3b2416", 0.28, 0.9);
        const bananaMat = vinyl("#ffd23f", 0.32, 0.8);
        const bananaGreenMat = vinyl("#9cbf3a", 0.4, 0.6);
        const tipMat = vinyl("#4a3a1c", 0.5, 0.3);
        const cheekMat = new THREE.MeshBasicMaterial({ color: "#ff9d7a", transparent: true, opacity: 0.4, depthWrite: false });

        const monkey = new THREE.Group();
        scene.add(monkey);
        const head = new THREE.Group();
        monkey.add(head);

        const sphere = (r: number, mat: THREE.Material, seg = 56) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat);

        // Cabeza
        const skull = sphere(1.35, furMat, 72);
        skull.scale.set(1.04, 0.97, 0.96);
        head.add(skull);
        // Mechón (tres gotas)
        [-0.22, 0, 0.22].forEach((x, i) => {
          const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.44, 24), furDarkMat);
          tuft.position.set(x, 1.32 + (i === 1 ? 0.07 : 0), 0.1);
          tuft.rotation.z = -x * 1.6;
          head.add(tuft);
        });
        // Orejas
        [-1, 1].forEach((s) => {
          const ear = sphere(0.52, furMat, 40);
          ear.scale.set(1, 1, 0.55);
          ear.position.set(s * 1.42, 0.12, -0.05);
          const inner = sphere(0.33, innerEarMat, 40);
          inner.scale.set(1, 1, 0.4);
          inner.position.set(s * 1.47, 0.12, 0.16);
          head.add(ear, inner);
        });
        // Máscara de la cara (dos lóbulos + hocico)
        [-0.42, 0.42].forEach((x) => {
          const lobe = sphere(0.62, skinMat);
          lobe.scale.set(1, 1.05, 0.55);
          lobe.position.set(x, 0.22, 0.98);
          head.add(lobe);
        });
        const muzzle = sphere(0.78, skinMat);
        muzzle.scale.set(1.12, 0.78, 0.62);
        muzzle.position.set(0, -0.42, 1.0);
        head.add(muzzle);
        // Ojos: negros y brillantes como el isotipo, con un reflejo café y doble brillo
        const eyes: THREE.Group[] = [];
        [-0.4, 0.4].forEach((x) => {
          const g = new THREE.Group();
          const eye = sphere(0.18, eyeMat, 40);
          eye.scale.set(1, 1.16, 0.7);
          const glint = sphere(0.1, irisMat, 24);
          glint.scale.set(1, 1, 0.3);
          glint.position.set(-0.03, -0.06, 0.1);
          const s1 = sphere(0.052, shineMat, 16);
          s1.position.set(0.055, 0.075, 0.115);
          const s2 = sphere(0.022, shineMat, 12);
          s2.position.set(-0.05, -0.06, 0.12);
          g.add(eye, glint, s1, s2);
          g.position.set(x, 0.28, 1.47);
          head.add(g);
          eyes.push(g);
        });
        // Cejas: suben un poco al parpadear y al mirar hacia arriba
        const brows: THREE.Mesh[] = [];
        [-1, 1].forEach((s) => {
          const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 6, 12), furDarkMat);
          brow.rotation.z = Math.PI / 2 - s * 0.16; // puntas internas arriba: gesto amable, no enojado
          brow.position.set(s * 0.42, 0.66, 1.4);
          head.add(brow);
          brows.push(brow);
        });
        // Nariz y sonrisa
        [-0.1, 0.1].forEach((x) => {
          const n = sphere(0.058, noseMat, 20);
          n.scale.set(1, 0.8, 0.8);
          n.position.set(x, -0.2, 1.58);
          head.add(n);
        });
        const smile = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 14, 48, Math.PI * 0.75), noseMat);
        smile.rotation.z = Math.PI + Math.PI * 0.125;
        smile.position.set(0, -0.42, 1.55);
        head.add(smile);
        // Mejillas
        [-0.72, 0.72].forEach((x) => {
          const c = sphere(0.15, cheekMat, 20);
          c.scale.set(1, 0.6, 0.3);
          c.position.set(x, -0.18, 1.32);
          head.add(c);
        });

        // Sombra en el piso
        const shadow = contactShadow();
        shadow.mesh.position.y = -1.75;
        scene.add(shadow.mesh);

        // Bananas en órbita (la órbita cabe en FIT_X; la cámara se ajusta a esa medida)
        const { geo: bGeo, curve } = bananaGeometry(0.62);
        const tipGeo = new THREE.CylinderGeometry(0.04, 0.055, 0.15, 12);
        const stemGeo = new THREE.CylinderGeometry(0.03, 0.05, 0.12, 12);
        const orbit = new THREE.Group();
        scene.add(orbit);
        const items: Array<{ g: THREE.Group; r: number; speed: number; phase: number; tilt: number }> = [];
        const N = mobile ? Math.min(bananas, 3) : bananas;
        for (let i = 0; i < N; i++) {
          const g = new THREE.Group();
          const b = new THREE.Mesh(bGeo, bananaMat);
          const tip = new THREE.Mesh(tipGeo, tipMat);
          tip.position.copy(curve.getPointAt(1).multiplyScalar(0.62));
          tip.rotation.z = -0.6;
          const stem = new THREE.Mesh(stemGeo, bananaGreenMat);
          stem.position.copy(curve.getPointAt(0).multiplyScalar(0.62));
          stem.rotation.z = 0.7;
          g.add(b, tip, stem);
          orbit.add(g);
          // Misma velocidad para todas: se mantienen repartidas y nunca se amontonan.
          const ring = i % 3;
          items.push({ g, r: 2.25 + ring * 0.2, speed: 0.36, phase: (i / N) * Math.PI * 2, tilt: 0.25 - ring * 0.22 });
        }
        // Estela de puntos (la red)
        const dotsN = mobile ? 180 : 360;
        const dpos = new Float32Array(dotsN * 3);
        for (let i = 0; i < dotsN; i++) {
          const a = (i / dotsN) * Math.PI * 2;
          const r = 2.15 + (i % 4) * 0.24;
          dpos.set([Math.cos(a) * r, Math.sin(a * 3) * 0.08, Math.sin(a) * r], i * 3);
        }
        const dotsGeo = new THREE.BufferGeometry();
        dotsGeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
        const dotsMat = new THREE.PointsMaterial({ size: 0.035, transparent: true, opacity: 0.7, depthWrite: false });
        const dots = new THREE.Points(dotsGeo, dotsMat);
        dots.rotation.x = 0.28;
        scene.add(dots);

        const applyTheme = () => {
          dotsMat.color = new THREE.Color(css("--leaf", "#4ade80"));
          const light = document.documentElement.dataset.theme === "light";
          renderer.toneMappingExposure = light ? 0.92 : 1.0;
          shadow.mat.opacity = light ? 0.55 : 0.85;
        };
        applyTheme();
        const mo = new MutationObserver(applyTheme);
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

        // Ajuste de cámara: aleja lo justo para que FIT_X × FIT_Y quepa completo en el lienzo.
        const resize = () => {
          const w = canvas.clientWidth;
          const h = canvas.clientHeight;
          if (!w || !h) return;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          const halfV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
          const halfH = halfV * camera.aspect;
          camera.position.z = Math.max(FIT_X / halfH, FIT_Y / halfV) + 0.6;
          camera.updateProjectionMatrix();
        };
        resize();

        // Mirada: sigue al puntero; si nadie lo mueve en 2.5 s, mira alrededor solo (en celular casi siempre).
        let tx = 0;
        let ty = 0;
        let cx = 0;
        let cy = 0;
        let lastMove = -1e9;
        const onMove = (e: PointerEvent) => {
          tx = (e.clientX / window.innerWidth - 0.5) * 2;
          ty = (e.clientY / window.innerHeight - 0.5) * 2;
          lastMove = performance.now();
        };
        if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });

        let nextBlink = 1.5;
        const render = (ms: number) => {
          const t = ms / 1000;
          if (ms - lastMove > 2500) {
            tx = Math.sin(t * 0.45) * 0.55 + Math.sin(t * 1.1) * 0.12;
            ty = Math.sin(t * 0.33 + 1) * 0.25;
          }
          cx += (tx - cx) * 0.06;
          cy += (ty - cy) * 0.06;
          head.rotation.y = cx * 0.5 + Math.sin(t * 0.6) * 0.05;
          head.rotation.x = cy * 0.3 + Math.sin(t * 0.8) * 0.03;
          head.rotation.z = -cx * 0.06;
          const bob = Math.sin(t * 1.2) * 0.08;
          monkey.position.y = bob;
          shadow.mesh.scale.setScalar(1 - bob * 0.6);
          // Parpadeo + cejas
          let blink = 1;
          if (t > nextBlink) {
            const k = (t - nextBlink) / 0.16;
            blink = k < 1 ? Math.abs(1 - 2 * k) : 1;
            if (k >= 1) nextBlink = t + 2.5 + ((t * 7) % 2.5);
          }
          eyes.forEach((e) => (e.scale.y = Math.max(0.08, blink)));
          const lift = (1 - blink) * 0.05 + Math.max(0, -cy) * 0.06;
          brows.forEach((b) => (b.position.y = 0.66 + lift));
          items.forEach((it) => {
            const a = t * it.speed + it.phase;
            it.g.position.set(Math.cos(a) * it.r, Math.sin(a) * 0.45 + it.tilt, Math.sin(a) * it.r * 0.55);
            it.g.rotation.set(t * 0.7 + it.phase, t * 0.9, a);
          });
          dots.rotation.y = t * 0.1;
          renderer.render(scene, camera);
        };

        // En movimiento reducido no hay bucle: se vuelve a dibujar el cuadro fijo al cambiar de tamaño.
        const ro = new ResizeObserver(() => {
          resize();
          if (reduce && compilado) dibujar(1200);
        });
        ro.observe(canvas);

        let raf = 0;
        let onScreen = true;
        /** Los shaders ya compilaron (antes no se dibuja: la compilación no bloquea el hilo). */
        let compilado = false;
        let primero = true;
        const dibujar = (ms: number) => {
          render(ms);
          if (primero) {
            primero = false;
            alPrimerCuadro();
          }
        };
        const loop = (ms: number) => {
          dibujar(ms);
          raf = requestAnimationFrame(loop);
        };
        const restart = () => {
          cancelAnimationFrame(raf);
          raf = 0;
          if (!compilado) return;
          if (reduce) {
            if (primero) dibujar(1200);
          } else if (!document.hidden && onScreen) raf = requestAnimationFrame(loop);
        };
        // No gasta batería cuando no se ve (fuera de pantalla o pestaña oculta).
        const io = new IntersectionObserver(([e]) => {
          onScreen = e.isIntersecting;
          restart();
        });
        io.observe(canvas);
        document.addEventListener("visibilitychange", restart);
        renderer
          .compileAsync(scene, camera)
          .catch(() => {
            /* se compila al dibujar */
          })
          .then(() => {
            if (!vivo) return;
            compilado = true;
            restart();
          });

        limpiar = () => {
          cancelAnimationFrame(raf);
          document.removeEventListener("visibilitychange", restart);
          window.removeEventListener("pointermove", onMove);
          io.disconnect();
          ro.disconnect();
          mo.disconnect();
          scene.traverse((o) => {
            const m = o as THREE.Mesh;
            m.geometry?.dispose?.();
            const mat = m.material as THREE.Material | THREE.Material[] | undefined;
            if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
            else mat?.dispose?.();
          });
          shadow.tex.dispose();
          envRT.dispose();
          soltar();
        };
      });
    });
  }
  return () => {
    vivo = false;
    cancelar?.();
    limpiar?.();
  };
}
