"""SOW-oficial.html -> SOW-oficial.docx/.pdf, same as build_sow.py, following the official Instawards SOW template."""
import os, sys, shutil, tempfile
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, D + "/build")
import build_sow as b
tmp = tempfile.mkdtemp(prefix="sowfonts")
for k, p in b.FONT_SOURCES.items():
    if not os.path.exists(p):
        p = "/System/Library/Fonts/Supplemental/" + os.path.basename(p)
    shutil.copy(p, os.path.join(tmp, k + ".ttf"))
html = open(D + "/SOW-oficial.html", encoding="utf-8").read()
b.build_docx(html, D + "/SOW-oficial.docx")
b.build_pdf(html, D + "/SOW-oficial.pdf", tmp + "/")
for f in ("SOW-oficial.docx", "SOW-oficial.pdf"):
    print(f, round(os.path.getsize(D + "/" + f) / 1024), "KB")
