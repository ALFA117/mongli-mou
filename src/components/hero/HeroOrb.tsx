"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/* Núcleo 3D del hero: una red (icosaedro en malla) rodeada de nodos y tres órbitas
   por donde viajan "paquetes" de dinero: MXN (oro), USDC (cian) y XLM (menta). */

function token(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export default function HeroOrb() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 767px)").matches;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !mobile });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0, 7.2);

    const group = new THREE.Group();
    scene.add(group);

    const coreGeo = new THREE.IcosahedronGeometry(1.55, mobile ? 1 : 2);
    const coreMat = new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.42 });
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);

    const innerGeo = new THREE.IcosahedronGeometry(0.62, 0);
    const innerMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, wireframe: true });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    group.add(inner);

    // Nube de nodos (los "Mongli" de cada cliente)
    const N = mobile ? 500 : 1100;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = Math.PI * (3 - Math.sqrt(5)) * i;
      const R = 2.05 + (i % 7) * 0.035;
      pos.set([Math.cos(th) * r * R, y * R, Math.sin(th) * r * R], i * 3);
    }
    const ptsGeo = new THREE.BufferGeometry();
    ptsGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const ptsMat = new THREE.PointsMaterial({ size: mobile ? 0.03 : 0.024, transparent: true, opacity: 0.8 });
    const points = new THREE.Points(ptsGeo, ptsMat);
    group.add(points);

    // Órbitas + paquetes
    const orbits: Array<{ ring: THREE.Mesh; packet: THREE.Mesh; speed: number; r: number; tilt: THREE.Euler; mat: THREE.MeshBasicMaterial; pmat: THREE.MeshBasicMaterial }> = [];
    const specs = [
      { r: 2.6, tilt: new THREE.Euler(1.2, 0.2, 0), speed: 0.55 },
      { r: 2.95, tilt: new THREE.Euler(0.5, 0.9, 0.3), speed: -0.42 },
      { r: 3.3, tilt: new THREE.Euler(1.9, -0.4, 0.6), speed: 0.33 },
    ];
    specs.forEach((s) => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.006, 6, 160), mat);
      ring.rotation.copy(s.tilt);
      const pmat = new THREE.MeshBasicMaterial();
      const packet = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 16), pmat);
      group.add(ring, packet);
      orbits.push({ ring, packet, speed: s.speed, r: s.r, tilt: s.tilt, mat, pmat });
    });

    const applyColors = () => {
      const accent = new THREE.Color(token("--accent", "#3df5a6"));
      const info = new THREE.Color(token("--info", "#5cc8ff"));
      const gold = new THREE.Color(token("--gold", "#ffc94d"));
      coreMat.color = accent;
      innerMat.color = gold;
      ptsMat.color = info;
      const tones = [gold, info, accent];
      orbits.forEach((o, i) => {
        o.mat.color = tones[i];
        o.pmat.color = tones[i];
      });
    };
    applyColors();
    const mo = new MutationObserver(applyColors);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let mx = 0;
    let my = 0;
    const onMove = (e: PointerEvent) => {
      mx = (e.clientX / window.innerWidth - 0.5) * 2;
      my = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    if (!reduce && window.matchMedia("(pointer: fine)").matches) {
      window.addEventListener("pointermove", onMove, { passive: true });
    }

    const v = new THREE.Vector3();
    const render = (t: number) => {
      const s = t / 1000;
      group.rotation.y = s * 0.14 + mx * 0.35;
      group.rotation.x = my * 0.22;
      core.scale.setScalar(1 + Math.sin(s * 1.3) * 0.035);
      inner.rotation.x = s * 0.6;
      inner.rotation.y = s * 0.4;
      points.rotation.y = -s * 0.05;
      orbits.forEach((o) => {
        const a = s * o.speed;
        v.set(Math.cos(a) * o.r, Math.sin(a) * o.r, 0).applyEuler(o.tilt);
        o.packet.position.copy(v);
      });
      renderer.render(scene, camera);
    };

    let raf = 0;
    const loop = (t: number) => {
      render(t);
      raf = requestAnimationFrame(loop);
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) raf = requestAnimationFrame(loop);
    };
    if (reduce) render(4000);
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
        const mat = m.material as THREE.Material | undefined;
        mat?.dispose?.();
      });
      renderer.dispose();
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="size-full" />;
}
