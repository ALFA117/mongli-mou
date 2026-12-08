"""SOW-oficial.html -> SOW-oficial.docx/.pdf, same as build_sow.py, following the official Instawards SOW template.

SOW-oficial.html in the repo is a TEMPLATE. For a version with real team data, copy it into
docs/instawards/private/ (ignored by git), fill it there and build it there:

    /tmp/sowvenv/bin/python -I docs/instawards/build/build_sow_oficial.py \
        --src docs/instawards/private/SOW-oficial.html --out docs/instawards/private

Options (or environment variables SOW_SRC / SOW_OUT):
    --src PATH  HTML to read (default: docs/instawards/SOW-oficial.html)
    --out DIR   folder for SOW-oficial.docx and .pdf (default: docs/instawards/;
                recommended for real data: docs/instawards/private/)
"""
import os, sys, shutil, tempfile
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, D + "/build")
import build_sow as b
src, out = b.paths(D + "/SOW-oficial.html")
tmp = tempfile.mkdtemp(prefix="sowfonts")
for k, p in b.FONT_SOURCES.items():
    if not os.path.exists(p):
        p = "/System/Library/Fonts/Supplemental/" + os.path.basename(p)
    shutil.copy(p, os.path.join(tmp, k + ".ttf"))
html = open(src, encoding="utf-8").read()
b.build_docx(html, os.path.join(out, "SOW-oficial.docx"))
b.build_pdf(html, os.path.join(out, "SOW-oficial.pdf"), tmp + "/")
shutil.rmtree(tmp, ignore_errors=True)
for f in ("SOW-oficial.docx", "SOW-oficial.pdf"):
    print(f, round(os.path.getsize(os.path.join(out, f)) / 1024), "KB")
