# NOTA (5-dic-2026): el nivel v1280 ya no se publica (perdía detalle fino a DPR 1.5); todos los
# celulares usan v1456. Si se vuelve a exportar, no copies los v1280 a public/cine/v2.
"""Exporta la revisión r3 de las escenas del recorrido a public/cine/v2 (archivos con caché inmutable).

Contrato de nombres (lo lee src/components/cine/escenas.ts):

    nivel   imagen                     tamaño      profundidad                     tamaño
    h2560   {id}-r3-h2560.webp         2560×1456   {id}-r3-h2560-prof.webp         1280×728
    v1456   {id}-r3-v1456.webp         1456×2560   {id}-r3-v1456-prof.webp         728×1280
    v1280   {id}-r3-v1280.webp         1280×2250   {id}-r3-v1280-prof.webp         640×1125

- h2560 y v1456: copias EXACTAS de {id}.webp y {id}_m.webp (sin recomprimir; se verifica el SHA-256).
- v1280 (celulares con DPR ≤ 1.5): hd/{id}_m.png → Lanczos a 1280×2250 → UnsharpMask(r=1.2, 40 %,
  umbral 2) → WebP con la calidad de CALIDAD_V1280 (q93 de base, method=6, sin sharp_yuv). La calidad
  sale de la compuerta de pantalla (ΔSSIM contra lo que hoy se ve con v1456 a 360/390/412 px a DPR 1.5,
  en reposo y en el zoom pico; ningún caso por debajo de hoy); se sube de 1 en 1 hasta q96 si una escena
  no pasa.
- Profundidad: WebP SIN PÉRDIDA en gris (R = G = B, 8 bits útiles).
  · h2560 y v1456: los mismos píxeles de {id}_depth.png y {id}_m_depth.png (se verifica diferencia 0).
  · v1280: exportar.profundidad_completa(id_m) (el mapa guiado a resolución completa) con Lanczos a
    640×1125. Antes se comprueba que esa misma función, reducida a 728×1280, da {id}_m_depth.png con
    diferencia 0; si no, se detiene.
  · Nada de near-lossless ni de resoluciones menores a la mitad del nivel: mueven los bordes de la oclusión.

Nunca sobrescribe un archivo -rN- con bytes distintos (tienen caché inmutable de un año): si los bytes
cambian, falla y pide subir la revisión (r4). Es idempotente: una segunda corrida no escribe nada.
No toca hd/, raw16/ ni los archivos sin revisión de public/cine/v2. Procesa una escena a la vez.

Uso: ~/.cache/mflux-venv/bin/python -I arte/cine2/exportar_r3.py [--json RUTA]
"""
import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))  # con -I el directorio del script no está en sys.path
import exportar as X  # noqa: E402  (misma guía de profundidad, mismas rutas)

HD, OUT, IDS = X.HD, X.OUT, X.IDS
REV = "r3"
ENFOQUE = dict(radius=1.2, percent=40, threshold=2)  # igual que exportar.py
V1280 = (1280, 2250)
PROF = {"h2560": (1280, 728), "v1456": (728, 1280), "v1280": (640, 1125)}
# Calidad WebP del nivel v1280 por escena (resultado de la compuerta de pantalla, 2026-12-05).
# Regla de la especificación: ΔSSIM medio ≥ 0 y peor caso ≥ −0.001. Aquí se aplicó una regla más
# estricta, para no verse peor en ningún momento: el peor caso (360/390/412 a DPR 1.5, reposo y pico)
# también ≥ 0. e4 y e6 pasaban la regla de la especificación a q93 (peor −0.00034 y −0.00003, en el
# zoom pico de 412×915) y no la estricta, así que van a q94 (peor +0.00117 y +0.00041).
CALIDAD_V1280 = {k: 93 for k in IDS} | {"e4": 94, "e6": 94}
Q_MAX = 96


class RevisionError(RuntimeError):
    pass


def nombre(iid: str, nivel: str, prof: bool = False) -> str:
    return f"{iid}-{REV}-{nivel}{'-prof' if prof else ''}.webp"


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def img_v1280(iid: str, q: int) -> bytes:
    """iid sin sufijo; parte de hd/{iid}_m.png (1456×2560)."""
    im = Image.open(HD / f"{iid}_m.png").convert("RGB")
    assert im.size == (1456, 2560), (iid, im.size)
    im = im.resize(V1280, Image.LANCZOS).filter(ImageFilter.UnsharpMask(**ENFOQUE))
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=q, method=6)
    return buf.getvalue()


def prof_webp(im: Image.Image) -> bytes:
    assert im.mode == "L", im.mode
    buf = io.BytesIO()
    im.save(buf, "WEBP", lossless=True, quality=100, method=6, exact=True)
    return buf.getvalue()


def decodificar(data: bytes) -> Image.Image:
    im = Image.open(io.BytesIO(data))
    im.load()
    return im


def verificar_gris(data: bytes, ref: np.ndarray) -> int:
    """Decodifica la profundidad WebP: exige R = G = B y devuelve max|R − ref|."""
    a = np.asarray(decodificar(data).convert("RGB"), np.int16)
    if not ((a[..., 0] == a[..., 1]).all() and (a[..., 1] == a[..., 2]).all()):
        raise AssertionError("la profundidad decodificada no es gris (R≠G≠B)")
    if a.shape[:2] != ref.shape:
        raise AssertionError(f"tamaño {a.shape[:2]} != {ref.shape}")
    return int(np.abs(a[..., 0] - ref.astype(np.int16)).max())


def escribir(dst: Path, data: bytes) -> str:
    if dst.exists():
        if dst.read_bytes() == data:
            return "igual"
        raise RevisionError(
            f"{dst.name} ya existe con otros bytes. Los archivos -{REV}- tienen caché inmutable: "
            f"no se sobrescriben. Suba la revisión (REV = 'r4') y actualice escenas.ts."
        )
    dst.write_bytes(data)
    return "nuevo"


def main(argv: list[str]) -> int:
    ruta_json = Path(argv[argv.index("--json") + 1]) if "--json" in argv else None
    OUT.mkdir(parents=True, exist_ok=True)
    filas: list[dict] = []
    errores: list[str] = []

    def fila(dst: Path, data: bytes, **extra) -> None:
        im = decodificar(data)
        filas.append(dict(archivo=dst.name, ancho=im.size[0], alto=im.size[1], modo=im.mode,
                          bytes=len(data), sha256=sha(data), **extra))

    for k in IDS:
        # 1. Copias exactas
        for nivel, src in (("h2560", f"{k}.webp"), ("v1456", f"{k}_m.webp")):
            data = (OUT / src).read_bytes()
            dst = OUT / nombre(k, nivel)
            estado = escribir(dst, data)
            ok = sha(dst.read_bytes()) == sha(data)
            if not ok:
                errores.append(f"{dst.name}: SHA distinto de {src}")
            fila(dst, data, nivel=nivel, tipo="img", origen=src, calidad="copia exacta (q del original)",
                 sha_igual_original=ok, estado=estado)

        # 2. Imagen v1280
        q = CALIDAD_V1280[k]
        if not 93 <= q <= Q_MAX:
            errores.append(f"{k}: calidad v1280 q{q} fuera de 93…{Q_MAX}")
        data = img_v1280(k, q)
        dst = OUT / nombre(k, "v1280")
        estado = escribir(dst, data)
        im = decodificar(data)
        if im.size != V1280:
            errores.append(f"{dst.name}: {im.size} != {V1280}")
        fila(dst, data, nivel="v1280", tipo="img", origen=f"hd/{k}_m.png", calidad=f"q{q} method=6",
             estado=estado)

        # 3. Profundidad h2560 y v1456: mismos píxeles que el PNG
        for nivel, src in (("h2560", f"{k}_depth.png"), ("v1456", f"{k}_m_depth.png")):
            png = OUT / src
            g = Image.open(png).convert("L")
            ref = np.asarray(g)
            data = prof_webp(g)
            dst = OUT / nombre(k, nivel, prof=True)
            estado = escribir(dst, data)
            dif = verificar_gris(data, ref)
            if dif != 0 or g.size != PROF[nivel]:
                errores.append(f"{dst.name}: diferencia {dif} o tamaño {g.size}")
            fila(dst, data, nivel=nivel, tipo="prof", origen=src, calidad="sin pérdida (lossless, method=6, exact)",
                 dif_max_vs_png=dif, gris_RGB_iguales=True, bytes_png=png.stat().st_size,
                 ahorro_vs_png=round(1 - len(data) / png.stat().st_size, 4), estado=estado)

        # 4. Profundidad v1280: misma función, comprobada contra v1456
        full = X.profundidad_completa(f"{k}_m")
        ref_m = np.asarray(Image.open(OUT / f"{k}_m_depth.png").convert("L"), np.int16)
        rep = np.asarray(X.reducir_profundidad(f"{k}_m", full, PROF["v1456"]), np.int16)
        dif_rep = int(np.abs(rep - ref_m).max())
        if dif_rep != 0:
            print(f"ALTO: profundidad_completa({k}_m) reducida a 728×1280 difiere {dif_rep} de {k}_m_depth.png")
            return 2
        g = X.reducir_profundidad(f"{k}_m", full, PROF["v1280"])
        del full, rep
        data = prof_webp(g)
        dst = OUT / nombre(k, "v1280", prof=True)
        estado = escribir(dst, data)
        dif = verificar_gris(data, np.asarray(g))
        if dif != 0:
            errores.append(f"{dst.name}: el WebP sin pérdida difiere {dif} del mapa")
        fila(dst, data, nivel="v1280", tipo="prof", origen=f"profundidad_completa({k}_m) Lanczos 640×1125",
             calidad="sin pérdida (lossless, method=6, exact)", dif_max_vs_mapa=dif, gris_RGB_iguales=True,
             reproduce_v1456_dif=dif_rep, estado=estado)
        print(f"{k}: listo", flush=True)

    # Ahorro de profundidad por orientación (≥ 12 % frente al PNG)
    for nivel in ("h2560", "v1456"):
        w = sum(f["bytes"] for f in filas if f["tipo"] == "prof" and f["nivel"] == nivel)
        p = sum(f["bytes_png"] for f in filas if f["tipo"] == "prof" and f["nivel"] == nivel)
        a = 1 - w / p
        print(f"ahorro profundidad {nivel}: {a:.1%} ({p} → {w} B)")
        if a < 0.12:
            errores.append(f"ahorro de profundidad {nivel} {a:.1%} < 12 %")

    print(f"\n{'archivo':28s} {'tamaño':>10s} {'modo':4s} {'KB':>7s}  calidad / estado")
    for f in filas:
        print(f"{f['archivo']:28s} {f['ancho']:4d}×{f['alto']:<5d} {f['modo']:4s} {f['bytes'] / 1024:7.1f}  "
              f"{f['calidad']} / {f['estado']}")
    for nivel in ("h2560", "v1456", "v1280"):
        for tipo in ("img", "prof"):
            t = sum(f["bytes"] for f in filas if f["nivel"] == nivel and f["tipo"] == tipo)
            print(f"total {nivel} {tipo:4s}: {t / 1e6:6.3f} MB")
    if ruta_json:
        ruta_json.write_text(json.dumps(dict(rev=REV, calidad_v1280=CALIDAD_V1280, archivos=filas,
                                             errores=errores), ensure_ascii=False, indent=1))
    for e in errores:
        print("ERROR", e)
    return 1 if errores else 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except RevisionError as e:
        print("ERROR", e)
        sys.exit(3)
