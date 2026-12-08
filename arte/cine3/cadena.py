"""Recorrido v3 «selva continua»: UNA cadena de imágenes encajadas con FLUX.2 Klein 4B (local, mflux).

Cada cuadro F[i] (2048×2048) es el centro de F[i−1] ampliado al doble y redibujado:
  1. recorte central 1024×1024 de F[i−1] (pixeles nativos);
  2. img2img a 1024 con el prompt del cuadro, conservando `keep` de la imagen (deja que el fondo
     evolucione hacia la siguiente parada del camino);
  3. candado de borde: la franja exterior vuelve a ser el recorte original (con fundido), así el
     cuadro encaja sin costura dentro del anterior;
  4. Lanczos a 2048 + pasada de nitidez img2img (conserva 0.72: solo agrega detalle fino).
Niveles: el centro de cada cuadro es la parte más clara (el fondo del camino) y, sin corrección, cada
cuadro sale más lavado que el anterior. Antes del paso 2 el recorte se estira (afín en luminancia,
igual en R, G y B) a los niveles objetivo de su tramo (atardecer → noche → cueva) y la transformación
(s, o) se guarda en gen/tono.json. En el sitio el shader aplica la inversa y la "exposición" de la
cámara pasa de un cuadro al siguiente poco a poco: el encajado sigue sin costura.
En el sitio, F[i+1] se dibuja dentro del centro de F[i] (factor Z = 2) y la cámara nunca salta.

Uso (con el venv de mflux):
  python -I cadena.py candidatas            # 3 portadas a 1024 en gen/f00_cand_s*.png
  python -I cadena.py portada <cand.png>    # nitidez de la elegida -> gen/f00.png
  python -I cadena.py cadena [desde] [hasta] # cuadros desde..hasta (omite los que ya existen)
  python -I cadena.py exportar              # profundidad + bandas webp en public/cine/v3
"""
import os
import sys
import time

import numpy as np
from PIL import Image, ImageFilter

AQUI = os.path.dirname(os.path.abspath(__file__))
GEN = os.path.join(AQUI, "gen")
PUB = os.path.normpath(os.path.join(AQUI, "..", "..", "public", "cine", "v3"))
REV = "s2"
S = 2048  # lado del cuadro maestro
C = S // 2  # recorte central (Z = 2)
BORDE = 0.14  # franja que se fija al recorte original (fracción del lado)
# Cuadros cuyo centro se despeja antes del img2img: lo que cruza el centro (la liana del platanar) crece
# al doble en cada cuadro y terminaría tapando la pantalla. El centro del recorte se difumina fuerte (queda
# solo el color) con grano encima (sin grano el modelo deja la mancha borrosa) y el modelo lo redibuja
# según el prompt; el borde sigue fijo al cuadro anterior. Con keep < 0.45 ignora la imagen entera.
DESPEJAR = {11: 0.5, 12: 0.5}  # cuadro -> keep del img2img

ESTILO = (
    "cinematic wide-angle photograph of one continuous ancient tropical rainforest, centered one-point "
    "perspective, the trail recedes to a vanishing point exactly at the center of the frame, emerald green "
    "foliage, volumetric mist, ultra detailed, sharp focus, rich natural texture, professional color grading, "
    "deep depth of field, everything in crisp focus from foreground to background, no bokeh, no blur, "
    "no text, no letters, no symbols, no glyphs, no logos, no people, no animals, no insects, no bugs, no monkeys"
)

# (prompt, keep) por cuadro. keep = cuánto de la imagen anterior se conserva en el paso 2.
# Paradas (escenas del sitio): f00 portada · f02 lianas · f05 verifica · f06 puente · f08 la red ·
# f10 API (platanal) · f12 cuadra (cascada y cueva). Los impares son el tramo entre dos paradas.
CUADROS = [
    ("view from the edge of a giant rainforest at golden hour sunset, a single ripe glowing yellow banana hanging from a liana in the left foreground, giant kapok trees framing both sides, a narrow mossy trail leads from the bottom center into a tunnel of trees toward a bright golden misty opening exactly in the center, warm banana-gold sunlight", None),
    ("inside the rainforest at sunset, the mossy trail continues straight toward the center, ancient thick knotted lianas begin to hang across the path in the distance, golden mist glowing at the vanishing point", 0.6),
    ("dark ancient rainforest corridor at late sunset, thick knotted lianas and heavy old rusted iron chains hanging on both sides close to the camera, massive moss-covered trunks, amber light shafts, the trail continues toward a glowing golden opening at the center", 0.55),
    ("the trail continues between hanging lianas and old chains toward a small clearing in the distance at the center, where an ancient round carved stone disc glows faintly golden, dusk light", 0.6),
    ("a jungle clearing at dusk, an ancient round carved stone disc covered in moss stands beside the trail, golden glyphs glowing softly on its face, overgrown temple ruins, the trail continues past it toward a misty golden opening at the center", 0.55),
    ("beyond the stone ruins the trail reaches the edge of a deep misty canyon at dusk, a long rope suspension bridge begins at the center and crosses into golden mist", 0.6),
    ("a long rope and wooden plank suspension bridge starting at the bottom center and crossing a deep misty rainforest canyon straight toward the center, blue hour, last orange glow on the horizon, a distant waterfall, mist below", 0.55),
    ("the far end of the rope suspension bridge enters a dark rainforest at nightfall, tiny warm golden points of light float in the air above the trail like glowing sparks, deep blue sky", 0.5),
    ("rainforest at night under a sky full of stars and the milky way, hundreds of tiny glowing golden light points floating between the trees connected by thin luminous threads, forming a glowing constellation network, the trail continues to the center", 0.5),
    ("a night rainforest trail lit by floating golden light points and luminous threads, in the distance at the center a grove of banana plants glowing with warm light", 0.5),
    ("a banana grove at night, huge bunches of ripe yellow bananas glowing warm gold hanging on the left and right, large glossy banana leaves, a mossy stone path continues toward a glowing waterfall far away at the center, everything sharp", 0.5),
    ("past the banana grove the stone path reaches a calm pool at the foot of a tall waterfall at the center, flat mossy rocks at the water's edge, warm golden light glowing behind the falling water, night, light mist, open unobstructed view straight to the center, nothing between the camera and the waterfall, no logs, no beams, no branches crossing the view", 0.52),
    ("a tall rainforest waterfall at night with a hidden cave behind it glowing with warm golden light at the center, wet mossy rocks and hanging roots framing the view, light spray, open unobstructed view straight to the center, nothing between the camera and the waterfall, no logs, no beams, no branches crossing the view", 0.52),
    ("approaching the curtain of falling water, the golden glowing cave chamber behind it at the center, wet rocks, spray catching the warm light, open unobstructed view straight to the center, nothing between the camera and the waterfall, no logs, no beams, no branches crossing the view", 0.55),
    ("inside a calm cave behind a waterfall, glowing with warm golden light at the center, wet stone walls and hanging roots, soft mist, open unobstructed view straight to the center, nothing between the camera and the waterfall, no logs, no beams, no branches crossing the view", 0.58),
]
N = len(CUADROS)
f = lambda i: os.path.join(GEN, f"f{i:02d}.png")
TONO = os.path.join(GEN, "tono.json")


def objetivo(i):
    """Niveles (negro, blanco) del recorte del cuadro i: percentiles 1 y 99 de su luminancia."""
    if i <= 5:
        return 0.02, 0.94  # selva al atardecer: contraste pleno
    if i <= 7:
        return 0.015, 0.88  # hora azul
    if i <= 12:
        return 0.01, 0.82  # noche con luciérnagas y platanar
    return 0.015, 0.9  # cascada y cueva dorada


def niveles(rec, i):
    """Estira el recorte a los niveles de su tramo. Devuelve la imagen y (s, o): x' = s·x + o."""
    a = np.asarray(rec, dtype=np.float32) / 255
    lum = a @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    lo, hi = np.percentile(lum, 1), np.percentile(lum, 99)
    tlo, thi = objetivo(i)
    sc = float(np.clip((thi - tlo) / max(1e-3, hi - lo), 0.6, 2.4))
    of = float(tlo - sc * lo)
    out = Image.fromarray((np.clip(a * sc + of, 0, 1) * 255 + 0.5).astype(np.uint8))
    return out, (sc, of)


def leer_tono():
    import json

    return json.load(open(TONO)) if os.path.exists(TONO) else {}


def guardar_tono(t):
    import json

    json.dump(t, open(TONO, "w"), indent=1, sort_keys=True)

_modelo = None


def modelo():
    global _modelo
    if _modelo is None:
        from mflux.models.common.resolution.config_resolution import ConfigResolution
        from mflux.models.flux2.variants import Flux2Klein

        cfg = ConfigResolution.resolve_restricted("flux2-klein-4b", "flux2-klein-4b", model_path=None, extra_keys=(), base_model=None)
        _modelo = Flux2Klein(model_config=cfg, quantize=8)
    return _modelo


def gen(prompt, w, h, seed, out, init=None, keep=None, steps=8):
    t = time.time()
    img = modelo().generate_image(
        seed=seed,
        prompt=prompt,
        width=w,
        height=h,
        guidance=1.0,
        image_path=init,
        num_inference_steps=steps,
        image_strength=keep,
        scheduler="flow_match_euler_discrete",
    )
    img.save(path=out)
    print(f"  {os.path.basename(out)} {w}x{h} {time.time() - t:.0f}s", flush=True)


def mascara(lado, borde):
    """1 en el interior, 0 en la franja exterior, con fundido suave (coseno) de un ancho = borde."""
    x = np.linspace(0, 1, lado)
    b = borde
    r = np.clip(np.minimum(x, 1 - x) / b, 0, 1)
    r = 0.5 - 0.5 * np.cos(np.pi * r)
    return np.outer(r, r)[..., None]


def despejado(rec, semilla=7):
    """El centro (disco de radio 0.30 del lado, fundido hasta 0.44) pasa a un difuminado muy fuerte con grano."""
    lado = rec.size[0]
    y, x = np.mgrid[0:lado, 0:lado] / (lado - 1) - 0.5
    d = np.sqrt(x * x + y * y)
    m = np.clip((0.44 - d) / (0.44 - 0.30), 0, 1)
    m = (0.5 - 0.5 * np.cos(np.pi * m))[..., None]
    a = np.asarray(rec, dtype=np.float32)
    b = np.asarray(rec.filter(ImageFilter.GaussianBlur(lado * 0.09)), dtype=np.float32)
    ruido = np.random.default_rng(semilla).normal(0, 38, a.shape).astype(np.float32)
    ruido = Image.fromarray(np.clip(128 + ruido, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    b = b + 1.6 * (np.asarray(ruido, dtype=np.float32) - 128)
    return Image.fromarray(np.clip(a * (1 - m) + b * m, 0, 255).astype(np.uint8))


def nitidez(src_png, out, prompt, seed):
    tmp = out[:-4] + "_lz.png"
    Image.open(src_png).convert("RGB").resize((S, S), Image.LANCZOS).save(tmp)
    gen(prompt + ", razor sharp, crisp fine detail", S, S, seed, out, init=tmp, keep=0.72)
    os.remove(tmp)


def candidatas():
    os.makedirs(GEN, exist_ok=True)
    p = CUADROS[0][0] + ", " + ESTILO
    for s in (11, 23, 37):
        out = os.path.join(GEN, f"f00_cand_s{s}.png")
        if not os.path.exists(out):
            gen(p, 1024, 1024, s, out, steps=4)


def portada(cand):
    nitidez(cand, f(0), CUADROS[0][0] + ", " + ESTILO, 100)


def cadena(desde=1, hasta=N - 1):
    for i in range(max(1, desde), min(N - 1, hasta) + 1):
        if os.path.exists(f(i)):
            continue
        prompt, keep = CUADROS[i]
        prompt = prompt + ", " + ESTILO
        prev = Image.open(f(i - 1)).convert("RGB")
        assert prev.size == (S, S), prev.size
        rec, so = niveles(prev.crop((C // 2, C // 2, C // 2 + C, C // 2 + C)), i)
        print(f"  niveles f{i:02d}: s={so[0]:.3f} o={so[1]:+.3f}", flush=True)
        p_rec = os.path.join(GEN, f"f{i:02d}_rec.png")
        if i in DESPEJAR:
            despejado(rec).save(p_rec)
            keep = min(keep, DESPEJAR[i])
        else:
            rec.save(p_rec)
        p_evo = os.path.join(GEN, f"f{i:02d}_evo.png")
        gen(prompt, C, C, 100 + i, p_evo, init=p_rec, keep=keep)
        # candado de borde: el exterior vuelve al recorte original
        m = mascara(C, BORDE)
        a = np.asarray(Image.open(p_evo).convert("RGB"), dtype=np.float32)
        b = np.asarray(rec, dtype=np.float32)
        mix = Image.fromarray(np.clip(a * m + b * (1 - m), 0, 255).astype(np.uint8))
        p_mix = os.path.join(GEN, f"f{i:02d}_mix.png")
        mix.save(p_mix)
        nitidez(p_mix, f(i), prompt, 200 + i)
        # la nitidez vuelve a tocar el borde: se vuelve a fijar (más angosto) contra el anterior ampliado
        g = np.asarray(Image.open(f(i)).convert("RGB"), dtype=np.float32)
        ref = np.asarray(rec.resize((S, S), Image.LANCZOS), dtype=np.float32)
        m2 = mascara(S, 0.05)
        Image.fromarray(np.clip(g * m2 + ref * (1 - m2), 0, 255).astype(np.uint8)).save(f(i))
        for t in (p_rec, p_evo, p_mix):
            os.remove(t)
        tono = leer_tono()
        tono[f"{i:02d}"] = [round(so[0], 5), round(so[1], 5)]
        guardar_tono(tono)


def exportar():
    import warnings

    warnings.filterwarnings("ignore")
    from transformers import pipeline

    os.makedirs(PUB, exist_ok=True)
    pipe = pipeline("depth-estimation", model="depth-anything/Depth-Anything-V2-Small-hf", device="mps")
    o = (S - 1152) // 2  # banda 16:9 centrada: 2048×1152 (h) y 1152×2048 (v)
    for i in range(N):
        if not os.path.exists(f(i)):
            break
        im = Image.open(f(i)).convert("RGB")
        d = np.asarray(pipe(im.resize((1024, 1024), Image.LANCZOS))["predicted_depth"].squeeze().cpu().float().numpy())
        d = (d - np.percentile(d, 1)) / max(1e-6, np.percentile(d, 99) - np.percentile(d, 1))
        dm = Image.fromarray((np.clip(d, 0, 1) * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)
        dm = dm.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(3))
        for k, box in (("h", (0, o, S, o + 1152)), ("v", (o, 0, o + 1152, S))):
            base = os.path.join(PUB, f"c{i:02d}-{REV}-{k}")
            im.crop(box).save(base + ".webp", quality=86, method=6)
            pd = dm.crop(box)
            pd.resize((pd.width // 2, pd.height // 2), Image.LANCZOS).save(base + "-prof.webp", lossless=True)
        print("  exportado", i, flush=True)
    # niveles de cada cuadro para el shader (cuadro 0 = identidad)
    tono = leer_tono()
    filas = ", ".join(f"[{tono.get(f'{i:02d}', [1, 0])[0]}, {tono.get(f'{i:02d}', [1, 0])[1]}]" for i in range(N))
    ts = os.path.normpath(os.path.join(AQUI, "..", "..", "src", "components", "cine", "tono.ts"))
    with open(ts, "w") as fh:
        fh.write(
            "/* Generado por arte/cine3/cadena.py exportar: NO editar a mano.\n"
            "   Niveles de cada cuadro de la cadena: el cuadro i se guardó como s·x + o del centro del i−1\n"
            "   (x en 0–1, igual en R, G y B). El shader aplica la inversa y pasa de uno a otro poco a poco. */\n"
            f"export const TONO: readonly (readonly [number, number])[] = [{filas}];\n"
        )


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "cadena"
    if cmd == "candidatas":
        candidatas()
    elif cmd == "portada":
        portada(sys.argv[2])
    elif cmd == "cadena":
        a = int(sys.argv[2]) if len(sys.argv) > 2 else 1
        b = int(sys.argv[3]) if len(sys.argv) > 3 else N - 1
        cadena(a, b)
    elif cmd == "exportar":
        exportar()
    print("LISTO", time.strftime("%H:%M:%S"), flush=True)
