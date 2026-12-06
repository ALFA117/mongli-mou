"""Exporta las tomas HD a public/cine/v2 (versión 3: más calidad, mismos nombres y tamaños).

Imágenes: WebP a tamaño completo (2560×1456 escritorio, 1456×2560 celular), con un enfoque leve
(UnsharpMask r=1.2, 40 %, umbral 2). Calidad 90 en e1…e6 y 86 en la portada (es el LCP); si un
archivo pasa su presupuesto se baja la calidad de 2 en 2 hasta su mínimo.

Profundidad: el mapa crudo de 16 bits de Depth Anything V2 (raw16/{id}.png, 910×518) se sube a
tamaño HD y se pasa por un filtro guiado con la foto (bordes limpios, sin halos ni escalones);
luego se le pone la MISMA distribución de valores que hd/{id}_depth.png (para que los `d` de
src/components/cine/escenas.ts sigan sirviendo) y se guarda a la mitad (1280×728 / 728×1280, gris 8 bits).
Los ids en CONSERVAR usan la profundidad anterior (hd/{id}_depth.png reducida), y los de MAXFILTER
llevan además un MaxFilter(3) a media resolución contra halos.

Solo lee hd/ y raw16/; es idempotente (dos corridas dan los mismos bytes).
Uso: ~/.cache/mflux-venv/bin/python -I arte/cine2/exportar.py

REVISIONES Y CACHÉ: el sitio sirve los archivos con revisión (public/cine/v2/{id}-rN-{nivel}.webp y
{id}-rN-{nivel}-prof.webp, hoy r3, generados por exportar_r3.py) con caché inmutable de un año. Una
nueva exportación NO debe sobrescribir ningún archivo -rN-: tiene que escribir con la revisión
siguiente (-r4-, -r5-…) y el código (src/components/cine/escenas.ts) tiene que apuntar a ella. Si se
reescribe un -rN- con otros bytes, los navegadores que ya lo tienen en caché seguirán viendo el viejo.
"""
import io
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageFilter

BASE = Path(__file__).resolve().parent
HD = BASE / "hd"
RAW = BASE / "raw16"
RESPALDO = BASE / "respaldo_v2_q84"  # solo para comparar percentiles (no se usa para exportar)
OUT = BASE.parents[1] / "public" / "cine" / "v2"

IDS = ["hero", "e1", "e2", "e3", "e4", "e5", "e6"]
SUFS = ["", "_m"]

# Calidad WebP: (inicial, mínimo, presupuesto en bytes)
KB = 1024
CALIDAD = {
    "hero": (86, 82, 480 * KB),
    "hero_m": (86, 82, 420 * KB),
}
CALIDAD_E = (90, 86, int(1.25 * 1024 * KB))
ENFOQUE = dict(radius=1.2, percent=40, threshold=2)

# Profundidad: filtro guiado
GUIA_R, GUIA_EPS = 10, 4e-3
CONSERVAR: set[str] = set()  # ids que conservan la profundidad anterior (ver log_v3.txt)
MAXFILTER: set[str] = set()  # ids con MaxFilter(3) a media resolución

TOPE_WEBP = int(10.8 * 1024 * KB)
TOPE_DEPTH = int(2.4 * 1024 * KB)
TOPE_TOTAL = int(13.2 * 1024 * KB)


def webp(iid: str) -> tuple[bytes, int]:
    im = Image.open(HD / f"{iid}.png").convert("RGB")
    im = im.filter(ImageFilter.UnsharpMask(**ENFOQUE))
    q, qmin, tope = CALIDAD.get(iid, CALIDAD_E)
    while True:
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=q, method=6)
        data = buf.getvalue()
        if len(data) <= tope or q - 2 < qmin:
            return data, q
        q -= 2


def guiado(I: np.ndarray, p: np.ndarray, r: int, eps: float) -> np.ndarray:
    m = lambda x: cv2.boxFilter(x, -1, (2 * r + 1, 2 * r + 1))
    mI, mp = m(I), m(p)
    a = (m(I * p) - mI * mp) / (m(I * I) - mI * mI + eps)
    b = mp - a * mI
    return m(a) * I + m(b)


def profundidad_completa(iid: str) -> Image.Image:
    """Mapa de profundidad guiado a resolución COMPLETA (la de hd/{iid}.png), gris 8 bits.

    Es el paso anterior a la reducción: misma guía, misma redistribución de percentiles contra
    hd/{iid}_depth.png y misma regla de CONSERVAR (devuelve hd/{iid}_depth.png tal cual).
    """
    cur = Image.open(HD / f"{iid}_depth.png").convert("L")
    W, H = cur.size
    if iid in CONSERVAR:
        return cur
    rgb = np.asarray(Image.open(HD / f"{iid}.png").convert("RGB"), np.float32) / 255
    guia = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    assert guia.shape == (H, W), (iid, guia.shape, (H, W))
    raw = np.asarray(Image.open(RAW / f"{iid}.png"), np.float32) / 65535
    p = np.clip(cv2.resize(raw, (W, H), interpolation=cv2.INTER_CUBIC), 0, 1)
    g = guiado(guia, p, GUIA_R, GUIA_EPS)
    qs = np.linspace(0, 1, 1025)
    ref = np.asarray(cur, np.float32) / 255
    g = np.interp(g, np.quantile(g, qs), np.quantile(ref, qs))
    return Image.fromarray(np.clip(g * 255 + 0.5, 0, 255).astype(np.uint8), "L")


def reducir_profundidad(iid: str, full: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Lanczos al tamaño pedido y, si el id está en MAXFILTER, MaxFilter(3) a ese tamaño."""
    im = full.resize(size, Image.LANCZOS)
    if iid in MAXFILTER:
        im = im.filter(ImageFilter.MaxFilter(3))
    return im


def profundidad(iid: str) -> bytes:
    full = profundidad_completa(iid)
    W, H = full.size
    im = reducir_profundidad(iid, full, (W // 2, H // 2))
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def escribir(dst: Path, data: bytes) -> None:
    if dst.exists() and dst.read_bytes() == data:
        return
    dst.write_bytes(data)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    errores: list[str] = []
    tw = td = 0
    print(f"{'archivo':22s} {'tamaño':>11s} {'KB':>6s}  nota")
    for k in IDS:
        for s in SUFS:
            iid = k + s
            data, q = webp(iid)
            dst = OUT / f"{iid}.webp"
            escribir(dst, data)
            esperado = Image.open(HD / f"{iid}.png").size
            with Image.open(dst) as im:
                im.load()
                if im.size != esperado:
                    errores.append(f"{dst.name}: {im.size} != {esperado}")
            _, _, tope = CALIDAD.get(iid, CALIDAD_E)
            if len(data) > tope:
                errores.append(f"{dst.name}: {len(data)} B pasa el presupuesto {tope} B")
            tw += len(data)
            print(f"{dst.name:22s} {str(esperado):>11s} {len(data) // KB:6d}  q{q}")

            dd = profundidad(iid)
            ddst = OUT / f"{iid}_depth.png"
            escribir(ddst, dd)
            esp_d = (esperado[0] // 2, esperado[1] // 2)
            with Image.open(ddst) as im:
                im.load()
                if im.size != esp_d or im.mode != "L":
                    errores.append(f"{ddst.name}: {im.size} {im.mode} != {esp_d} L")
                nota = "conservada" if iid in CONSERVAR else "guiada"
                if iid in MAXFILTER:
                    nota += "+max3"
                viejo = RESPALDO / f"{iid}_depth.png"
                if viejo.exists():
                    a = np.percentile(np.asarray(im, np.float32), [5, 25, 50, 75, 95])
                    b = np.percentile(np.asarray(Image.open(viejo).convert("L"), np.float32), [5, 25, 50, 75, 95])
                    dif = float(np.abs(a - b).max())
                    nota += f"  Δpercentiles {dif:.1f}/255"
                    if dif > 2:
                        errores.append(f"{ddst.name}: percentiles difieren {dif:.1f}/255")
            td += len(dd)
            print(f"{ddst.name:22s} {str(esp_d):>11s} {len(dd) // KB:6d}  {nota}")
    total = tw + td
    print(f"WebP        {tw / 1048576:6.2f} MB (tope {TOPE_WEBP / 1048576:.1f})")
    print(f"Profundidad {td / 1048576:6.2f} MB (tope {TOPE_DEPTH / 1048576:.1f})")
    print(f"TOTAL       {total / 1048576:6.2f} MB (tope {TOPE_TOTAL / 1048576:.1f})")
    if tw > TOPE_WEBP:
        errores.append("WebP pasa su tope")
    if td > TOPE_DEPTH:
        errores.append("profundidad pasa su tope")
    if total > TOPE_TOTAL:
        errores.append("TOTAL pasa su tope")
    for e in errores:
        print("ERROR", e)
    return 1 if errores else 0


if __name__ == "__main__":
    sys.exit(main())
