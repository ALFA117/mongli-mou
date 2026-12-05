"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/* Mongli en 3D: una cabeza de mono propia, hecha con primitivas (no es un modelo de terceros),
   con acabado de juguete de vinil. Sigue al puntero, parpadea y lo orbitan bananas que son
   los pagos viajando por la red. */

function css(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function bananaGeometry(scale = 1) {
  // Curva de banana + radio que se adelgaza hacia las puntas.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.9, 0.35, 0),
    new THREE.Vector3(-0.45, -0.12, 0.05),
    new THREE.Vector3(0.1, -0.28, 0),
    new THREE.Vector3(0.6, -0.1, -0.05),
    new THREE.Vector3(0.95, 0.32, 0),
  ]);
  const segs = 48;
  const radial = 10;
  const geo = new THREE.TubeGeometry(curve, segs, 0.25, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const center = curve.getPointAt(t);
    const taper = Math.pow(Math.sin(Math.PI * Math.min(Math.max(t, 0.02), 0.98)), 0.55);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      p.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(taper);
      // banana con aristas suaves: aplana un poco en 5 caras
      p.add(center);
      pos.setXYZ(idx, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  geo.scale(scale, scale, scale);
  return { geo, curve };
}

export default function MonkeyScene({ bananas = 3 }: { bananas?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 767px)").matches;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0.1, 9);

    // Luces de estudio
    scene.add(new THREE.HemisphereLight(0xfff4dd, 0x1c2a1e, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 4, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffd23f, 1.6);
    rim.position.set(-4, 2, -3);
    scene.add(rim);
    const fill = new THREE.PointLight(0xffe2b8, 4, 12);
    fill.position.set(-3, -2, 3);
    scene.add(fill);

    const vinyl = (color: string, rough = 0.38) =>
      new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.8, clearcoatRoughness: 0.25, sheen: 0.3 });

    const furMat = vinyl("#7a4a2a");
    const furDarkMat = vinyl("#5e3820");
    const skinMat = vinyl("#f3d9b1", 0.45);
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: "#14110d", roughness: 0.08, clearcoat: 1 });
    const shineMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    const noseMat = vinyl("#3b2416", 0.3);
    const bananaMat = vinyl("#ffd23f", 0.35);
    const tipMat = vinyl("#4a3a1c", 0.5);

    const monkey = new THREE.Group();
    scene.add(monkey);
    const head = new THREE.Group();
    monkey.add(head);

    const sphere = (r: number, mat: THREE.Material, seg = 48) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat);

    // Cabeza
    const skull = sphere(1.35, furMat);
    skull.scale.set(1.04, 0.97, 0.96);
    head.add(skull);
    // Mechón (tres gotas)
    [-0.22, 0, 0.22].forEach((x, i) => {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 20), furDarkMat);
      tuft.position.set(x, 1.32 + (i === 1 ? 0.06 : 0), 0.1);
      tuft.rotation.z = -x * 1.6;
      head.add(tuft);
    });
    // Orejas
    [-1, 1].forEach((s) => {
      const ear = sphere(0.52, furMat, 32);
      ear.scale.set(1, 1, 0.55);
      ear.position.set(s * 1.42, 0.12, -0.05);
      const inner = sphere(0.33, skinMat, 32);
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
    // Ojos
    const eyes: THREE.Group[] = [];
    [-0.4, 0.4].forEach((x) => {
      const g = new THREE.Group();
      const e = sphere(0.17, eyeMat, 32);
      e.scale.set(1, 1.15, 0.7);
      const s1 = sphere(0.05, shineMat, 16);
      s1.position.set(0.05, 0.07, 0.1);
      g.add(e, s1);
      g.position.set(x, 0.28, 1.47);
      head.add(g);
      eyes.push(g);
    });
    // Nariz y sonrisa
    [-0.1, 0.1].forEach((x) => {
      const n = sphere(0.055, noseMat, 16);
      n.position.set(x, -0.2, 1.58);
      head.add(n);
    });
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 12, 40, Math.PI * 0.75), noseMat);
    smile.rotation.z = Math.PI + Math.PI * 0.125;
    smile.position.set(0, -0.42, 1.55);
    head.add(smile);
    // Mejillas
    [-0.72, 0.72].forEach((x) => {
      const c = sphere(0.14, new THREE.MeshBasicMaterial({ color: "#ff9d7a", transparent: true, opacity: 0.45 }), 16);
      c.scale.set(1, 0.6, 0.3);
      c.position.set(x, -0.18, 1.32);
      head.add(c);
    });

    // Bananas en órbita
    const { geo: bGeo, curve } = bananaGeometry(0.72);
    const tipGeo = new THREE.CylinderGeometry(0.045, 0.06, 0.16, 10);
    const orbit = new THREE.Group();
    scene.add(orbit);
    const items: Array<{ g: THREE.Group; r: number; speed: number; phase: number; tilt: number }> = [];
    const N = mobile ? Math.min(bananas, 2) : bananas;
    for (let i = 0; i < N; i++) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(bGeo, bananaMat);
      const tip = new THREE.Mesh(tipGeo, tipMat);
      const end = curve.getPointAt(1).multiplyScalar(0.72);
      tip.position.copy(end);
      tip.rotation.z = -0.6;
      g.add(b, tip);
      orbit.add(g);
      items.push({ g, r: 2.55 + i * 0.28, speed: 0.45 - i * 0.08, phase: (i / N) * Math.PI * 2, tilt: 0.35 - i * 0.3 });
    }
    // Estela de puntos (la red)
    const dotsN = mobile ? 160 : 320;
    const dpos = new Float32Array(dotsN * 3);
    for (let i = 0; i < dotsN; i++) {
      const a = (i / dotsN) * Math.PI * 2;
      const r = 2.5 + (i % 4) * 0.28;
      dpos.set([Math.cos(a) * r, Math.sin(a * 3) * 0.08, Math.sin(a) * r], i * 3);
    }
    const dotsGeo = new THREE.BufferGeometry();
    dotsGeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
    const dotsMat = new THREE.PointsMaterial({ size: 0.035, transparent: true, opacity: 0.7 });
    const dots = new THREE.Points(dotsGeo, dotsMat);
    dots.rotation.x = 0.28;
    scene.add(dots);

    const applyTheme = () => {
      dotsMat.color = new THREE.Color(css("--leaf", "#4ade80"));
      const light = document.documentElement.dataset.theme === "light";
      renderer.toneMappingExposure = light ? 0.95 : 1.05;
    };
    applyTheme();
    const mo = new MutationObserver(applyTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = w < 420 ? 10.2 : 9;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 2;
      ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });

    let nextBlink = 1.5;
    const render = (ms: number) => {
      const t = ms / 1000;
      cx += (tx - cx) * 0.06;
      cy += (ty - cy) * 0.06;
      head.rotation.y = cx * 0.5 + Math.sin(t * 0.6) * 0.06;
      head.rotation.x = cy * 0.3 + Math.sin(t * 0.8) * 0.03;
      monkey.position.y = Math.sin(t * 1.2) * 0.07;
      // Parpadeo
      let blink = 1;
      if (t > nextBlink) {
        const k = (t - nextBlink) / 0.16;
        blink = k < 1 ? Math.abs(1 - 2 * k) : 1;
        if (k >= 1) nextBlink = t + 2.5 + ((t * 7) % 2.5);
      }
      eyes.forEach((e) => (e.scale.y = Math.max(0.08, blink)));
      items.forEach((it) => {
        const a = t * it.speed + it.phase;
        it.g.position.set(Math.cos(a) * it.r, Math.sin(a) * 0.55 + it.tilt, Math.sin(a) * it.r * 0.55);
        it.g.rotation.set(t * 0.7 + it.phase, t * 0.9, a);
        const behind = it.g.position.z < -0.2;
        it.g.visible = true;
        it.g.renderOrder = behind ? 0 : 2;
      });
      dots.rotation.y = t * 0.1;
      renderer.render(scene, camera);
    };

    let raf = 0;
    const loop = (ms: number) => {
      render(ms);
      raf = requestAnimationFrame(loop);
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) raf = requestAnimationFrame(loop);
    };
    if (reduce) render(1200);
    else raf = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", vis);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("pointermove", onMove);
      ro.disconnect();
      mo.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      renderer.dispose();
    };
  }, [bananas]);

  return <canvas ref={ref} aria-hidden className="size-full" />;
}
