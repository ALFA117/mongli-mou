"""Regenerate SOW.docx and SOW.pdf from SOW.html (English SOW for the Instawards form).

Usage (macOS):
    python3 -m venv /tmp/sowvenv
    /tmp/sowvenv/bin/pip install xhtml2pdf python-docx htmldocx
    /tmp/sowvenv/bin/python -I docs/instawards/build/build_sow.py

Edit SOW.html first (replace every [PLACEHOLDER]); this script never edits it.

SOW.html in the repo is a TEMPLATE. Never commit a copy with real team data.
For a version with real data, copy the HTML into docs/instawards/private/
(ignored by git, see .gitignore), fill it there and build it there:

    /tmp/sowvenv/bin/python -I docs/instawards/build/build_sow.py \
        --src docs/instawards/private/SOW.html --out docs/instawards/private

Options (or environment variables):
    --src PATH  / SOW_SRC  HTML to read (default: docs/instawards/SOW.html)
    --out DIR   / SOW_OUT  folder for SOW.docx and SOW.pdf (default: docs/instawards/)
                           Recommended for real data: docs/instawards/private/
Fonts: Arial and Arial Unicode from macOS, copied to a temp folder because ReportLab
does not like paths with spaces.
"""
import argparse, os, re, shutil, sys, tempfile
from xhtml2pdf import pisa
from xhtml2pdf import default as x2default
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.fonts import addMapping
from docx import Document
from docx.shared import Pt, Mm, RGBColor
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from htmldocx import HtmlToDocx

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, "SOW.html")
PRIVATE = os.path.join(ROOT, "private")  # ignored by git: put versions with real data here
FONT_SOURCES = {
    "arial": "/System/Library/Fonts/Supplemental/Arial.ttf",
    "arialbd": "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "ariali": "/System/Library/Fonts/Supplemental/Arial Italic.ttf",
    "arialbi": "/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf",
    "arialuni": "/Library/Fonts/Arial Unicode.ttf",
}


def paths(default_src, argv=None):
    """Read --src/--out (or SOW_SRC/SOW_OUT). Returns (src_html, out_dir)."""
    ap = argparse.ArgumentParser(description="Build DOCX and PDF from an SOW HTML file.")
    ap.add_argument("--src", default=os.environ.get("SOW_SRC", default_src),
                    help="HTML to read (default: %(default)s)")
    ap.add_argument("--out", default=os.environ.get("SOW_OUT", ROOT),
                    help="output folder (default: %(default)s; recommended for real data: " + PRIVATE + ")")
    a = ap.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    if os.path.abspath(a.out) != os.path.abspath(PRIVATE) and os.path.abspath(a.src).startswith(os.path.abspath(PRIVATE)):
        print("Warning: source is in private/ but output is not; the result may contain real data and is NOT ignored by git.")
    return a.src, a.out


def build_pdf(source_html, out, FD):
    for name, file in [("Body","arial"),("Body-Bold","arialbd"),("Body-Italic","ariali"),("Body-BoldItalic","arialbi"),("Sym","arialuni")]:
        pdfmetrics.registerFont(TTFont(name, FD + file + ".ttf"))
    pdfmetrics.registerFontFamily("Body", normal="Body", bold="Body-Bold", italic="Body-Italic", boldItalic="Body-BoldItalic")
    for b, i, n in [(0,0,"Body"),(1,0,"Body-Bold"),(0,1,"Body-Italic"),(1,1,"Body-BoldItalic")]:
        addMapping("body", b, i, n)
    for b, i in [(0,0),(1,0),(0,1),(1,1)]:
        addMapping("sym", b, i, "Sym")
    x2default.DEFAULT_FONT["body"] = "body"
    x2default.DEFAULT_FONT["sym"] = "sym"
    html = source_html
    pdf_css = f"""
    @page {{ size: letter; margin: 16mm 15mm 18mm 15mm;
      @frame footer {{ -pdf-frame-content: pdffooter; bottom: 8mm; margin-left: 15mm; margin-right: 15mm; height: 8mm; }} }}
    body {{ font-family: Body; font-size: 9.5pt; line-height: 1.3; }}
    h1 {{ font-size: 20pt; }}
    h2 {{ font-size: 13pt; border-bottom: 2pt solid #E0B020; padding-bottom: 2pt; margin-top: 8pt; -pdf-keep-with-next: true; }}
    h3 {{ font-size: 10.5pt; margin-top: 8pt; -pdf-keep-with-next: true; }}
    table {{ font-size: 8.8pt; }}
    th, td {{ padding: 3pt 4pt; }}
    .sym {{ font-family: sym; }}
    .cover {{ padding: 10pt 12pt; }}
    .tag {{ border: 1pt solid #1a1a1a; padding: 1pt 4pt; }}
    #pdffooter {{ font-size: 8pt; color: #666; text-align: center; }}
    """
    html = html.replace("</head>", f"<style>{pdf_css}</style></head>")
    # Glyphs missing from Arial -> Arial Unicode.
    for ent in ["&#9744;", "&#9746;"]:
        html = html.replace(ent, f'<span class="sym">{ent}</span>')
    html = html.replace("<body>", '<body><div id="pdffooter">Mongli.mou &middot; Instawards SOW &middot; page <pdf:pagenumber/> of <pdf:pagecount/></div>', 1)
    with open(out, "wb") as fh:
        res = pisa.CreatePDF(html, dest=fh, encoding="utf-8")
    if res.err:
        raise SystemExit("PDF build failed")


def build_docx(source_html, out):
    html = source_html
    body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
    # Tag spans are visual only; a page break class is not understood by htmldocx.
    body = re.sub(r'<div class="cover">\s*<h1>(.*?)</h1>\s*<div class="sub">(.*?)</div>(.*?)</div>',
                  lambda m: '<h1>' + m.group(1) + '</h1><p>' + m.group(2) + '</p><p><b>' + ' · '.join(re.findall(r'<span class="tag">(.*?)</span>', m.group(3))) + '</b></p>',
                  body, count=1, flags=re.S)
    body = re.sub(r'<span class="(?:ph|box|sym)">(.*?)</span>', r'\1', body)
    body = body.replace('<span class="note">', '').replace('</i></span>', '</i>')

    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Mm(215.9), Mm(279.4)
    for side in ("left_margin", "right_margin"):
        setattr(sec, side, Mm(18))
    sec.top_margin = sec.bottom_margin = Mm(18)
    st = doc.styles["Normal"]
    st.font.name = "Arial"; st.font.size = Pt(10)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), "Arial")
    for name, size in (("Heading 1", 20), ("Heading 2", 14), ("Heading 3", 11)):
        s = doc.styles[name]; s.font.name = "Arial"; s.font.size = Pt(size); s.font.color.rgb = RGBColor(0x1A, 0x1A, 0x1A)

    parser = HtmlToDocx()
    parser.table_style = "Table Grid"
    parser.add_html_to_document(body, doc)

    # Shade header rows (first row of every table) and bold them.
    for t in doc.tables:
        t.style = doc.styles["Table Grid"]
        tblPr = t._tbl.tblPr
        borders = OxmlElement("w:tblBorders")
        for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
            e = OxmlElement("w:" + edge)
            e.set(qn("w:val"), "single"); e.set(qn("w:sz"), "4"); e.set(qn("w:space"), "0"); e.set(qn("w:color"), "9A9A9A")
            borders.append(e)
        tblPr.append(borders)
        for row in t.rows:
            for cell in row.cells:
                tcPr = cell._tc.get_or_add_tcPr()
                tcb = OxmlElement("w:tcBorders")
                for edge in ("top", "left", "bottom", "right"):
                    e = OxmlElement("w:" + edge)
                    e.set(qn("w:val"), "single"); e.set(qn("w:sz"), "4"); e.set(qn("w:space"), "0"); e.set(qn("w:color"), "9A9A9A")
                    tcb.append(e)
                tcPr.append(tcb)
    for t in doc.tables[1:]:
        for cell in t.rows[0].cells:
            tcPr = cell._tc.get_or_add_tcPr()
            shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), "F4E7B8")
            tcPr.append(shd)
    doc.save(out)



def main():
    src, out = paths(SRC)
    tmp = tempfile.mkdtemp(prefix="sowfonts")
    for key, path in FONT_SOURCES.items():
        if not os.path.exists(path):
            alt = "/System/Library/Fonts/Supplemental/" + os.path.basename(path)
            path = alt if os.path.exists(alt) else path
        shutil.copy(path, os.path.join(tmp, key + ".ttf"))
    html = open(src, encoding="utf-8").read()
    left = re.findall(r"\[[A-Z0-9@_ ,\.\u2026\u201c\u201d\"-]{6,}[^\]]*\]", re.sub(r"<[^>]+>", "", html))
    if left:
        print("Warning: placeholders still in", os.path.basename(src) + ":", sorted(set(left)))
    build_docx(html, os.path.join(out, "SOW.docx"))
    build_pdf(html, os.path.join(out, "SOW.pdf"), tmp + "/")
    shutil.rmtree(tmp, ignore_errors=True)
    for f in ("SOW.docx", "SOW.pdf"):
        size = os.path.getsize(os.path.join(out, f))
        print(f, round(size / 1024), "KB", "(OK, under 10 MB)" if size < 10 * 1024 * 1024 else "(TOO BIG)")


if __name__ == "__main__":
    main()
