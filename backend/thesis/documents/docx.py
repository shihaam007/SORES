"""
A small Word (.docx) writer with the standard library only (research.md R8): a .docx is a zip of
WordprocessingML parts, like forms/xlsx.py does for Excel.

    build(doc) -> bytes

`doc` is the assembled document from thesis/documents/book.py:
    {"title", "front": [lines for the title page], "format": {...},
     "chapters": [{"label": "CHAPTER ONE", "title", "sections": [{"number": "1.1", "title", "blocks": [...]}]}],
     "references": {"title", "items": [text, ...]}, "language"}

Blocks: {"type": "p", "runs": [(text, {"bold", "italic", "mark"})]}, {"type": "li", "ordered", "n", "runs"},
{"type": "table", "label", "title", "columns", "rows", "note"}, {"type": "figure", "label", "title", "chart"}
(the chart is drawn as a PNG and embedded). The book adds "declaration", "approval", "abstract", "lists"
and "appendices" (see book.assemble).

What Word gets: page size A4, margins / font / size / line spacing from the thesis settings,
Heading 1-2 styles (so the table of contents works), a TOC field Word fills when the file opens
(updateFields), a page-number footer, a new page per chapter, tables with a caption, references with
a hanging indent, and [Add: ...] markers highlighted so the student sees what is left to do.
"""

import io
import re
import zipfile
from datetime import datetime, timezone
from xml.sax.saxutils import escape

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
WP_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
PIC_NS = "http://schemas.openxmlformats.org/drawingml/2006/picture"
IMAGE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"
EMU_PER_INCH = 914400
FIGURE_WIDTH_IN = 6.0

DEFAULT_FORMAT = {"font": "Times New Roman", "font_size": 12, "line_spacing": 1.5, "margins": "2.54cm",
                  "heading_numbering": True}
INVALID_XML = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")


def _x(text):
    return escape(INVALID_XML.sub("", str(text or "")))


def twips(value, default=1440):
    """'2.54cm' / '1in' / '25mm' / 2.54 (cm) -> twentieths of a point."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return int(value / 2.54 * 1440)
    m = re.fullmatch(r"\s*([\d.]+)\s*(cm|mm|in|pt)?\s*", str(value or ""))
    if not m:
        return default
    n, unit = float(m.group(1)), (m.group(2) or "cm")
    per = {"cm": 1440 / 2.54, "mm": 144 / 2.54, "in": 1440, "pt": 20}[unit]
    out = int(n * per)
    return out if 360 <= out <= 4320 else default


def fmt(settings):
    out = dict(DEFAULT_FORMAT)
    for k, v in (settings or {}).items():
        if k in out and v not in (None, ""):
            out[k] = v
    try:
        out["font_size"] = max(8, min(20, float(out["font_size"])))
        out["line_spacing"] = max(1.0, min(3.0, float(out["line_spacing"])))
    except (TypeError, ValueError):
        out["font_size"], out["line_spacing"] = 12, 1.5
    out["font"] = str(out["font"])[:60]
    return out


# ------------------------------------------------------------------ runs and paragraphs
def run(text, *, bold=False, italic=False, mark=False, size=None, caps=False):
    props = []
    if bold:
        props.append("<w:b/>")
    if italic:
        props.append("<w:i/>")
    if caps:
        props.append("<w:caps/>")
    if size:
        props.append(f'<w:sz w:val="{int(size * 2)}"/><w:szCs w:val="{int(size * 2)}"/>')
    if mark:
        props.append('<w:highlight w:val="yellow"/>')
    rpr = f"<w:rPr>{''.join(props)}</w:rPr>" if props else ""
    return f'<w:r>{rpr}<w:t xml:space="preserve">{_x(text)}</w:t></w:r>'


def para(runs_xml, *, style=None, align=None, indent=None, hanging=None, keep_next=False, page_break_before=False,
         spacing_after=None, rtl=False):
    props = []
    if style:
        props.append(f'<w:pStyle w:val="{style}"/>')
    if keep_next:
        props.append("<w:keepNext/>")
    if page_break_before:
        props.append("<w:pageBreakBefore/>")
    if rtl:
        props.append("<w:bidi/>")
    if spacing_after is not None:
        props.append(f'<w:spacing w:after="{spacing_after}"/>')
    if indent is not None or hanging is not None:
        attrs = f' w:left="{indent or 0}"' + (f' w:hanging="{hanging}"' if hanging else "")
        props.append(f"<w:ind{attrs}/>")
    if align:
        props.append(f'<w:jc w:val="{align}"/>')
    ppr = f"<w:pPr>{''.join(props)}</w:pPr>" if props else ""
    return f"<w:p>{ppr}{runs_xml}</w:p>"


def page_break():
    return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'


def _runs(runs):
    return "".join(run(t, bold=o.get("bold", False), italic=o.get("italic", False), mark=o.get("mark", False))
                   for t, o in runs)


def toc(title):
    """A table-of-contents field; Word fills it in when the document opens (settings: updateFields)."""
    field = ('<w:p><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>'
             '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r>'
             '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
             f'{run("Right-click and choose Update Field to show the table of contents.", italic=True)}'
             '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>')
    return para(run(title, bold=True), style="TOCHeading", align="center") + field


def table(block, number):
    cols = [str(c) for c in block.get("columns") or []]
    rows = [[str(v) for v in r] for r in block.get("rows") or []]
    if not cols:
        return ""
    width = 9000 // max(1, len(cols))
    grid = "".join(f'<w:gridCol w:w="{width}"/>' for _ in cols)

    def cell(text, header=False):
        return (f'<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/></w:tcPr>'
                f'{para(run(text, bold=header), style="TableText")}</w:tc>')

    head = "<w:tr><w:trPr><w:tblHeader/></w:trPr>" + "".join(cell(c, True) for c in cols) + "</w:tr>"
    body = "".join("<w:tr>" + "".join(cell(v) for v in (r + [""] * len(cols))[:len(cols)]) + "</w:tr>" for r in rows)
    borders = "".join(f'<w:{side} w:val="single" w:sz="4" w:space="0" w:color="808080"/>'
                      for side in ("top", "left", "bottom", "right", "insideH", "insideV"))
    label = block.get("label") or f"Table {number}"
    caption = para(run(f"{label}: ", bold=True) + run(block.get("title", "")), style="Caption", keep_next=True)
    xml = (f'{caption}<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/>'
           f'<w:tblBorders>{borders}</w:tblBorders></w:tblPr><w:tblGrid>{grid}</w:tblGrid>{head}{body}</w:tbl>')
    if block.get("note"):
        xml += para(run(block["note"], italic=True, size=10), style="Caption")
    return xml


def png_size(data):
    """(width, height) in pixels from a PNG header, or None."""
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")


def picture(rel_id, number, size, width_in=FIGURE_WIDTH_IN):
    """An inline picture run, FIGURE_WIDTH_IN wide, keeping the image's aspect ratio."""
    w, h = size
    cx = int(width_in * EMU_PER_INCH)
    cy = int(cx * h / max(1, w))
    return (f'<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/>'
            f'<wp:docPr id="{number}" name="Figure {number}"/><wp:cNvGraphicFramePr>'
            f'<a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
            f'<a:graphic><a:graphicData uri="{PIC_NS}"><pic:pic><pic:nvPicPr>'
            f'<pic:cNvPr id="{number}" name="image{number}.png"/><pic:cNvPicPr/></pic:nvPicPr>'
            f'<pic:blipFill><a:blip r:embed="{rel_id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
            f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>'
            f'</wp:inline></w:drawing></w:r>')


class Body:
    """document.xml, built part by part; figures add their PNG to `media` (name -> bytes)."""

    def __init__(self, doc, f):
        self.doc, self.f, self.rtl = doc, f, doc.get("language") == "ar"
        self.parts, self.media, self.table_no = [], {}, 0

    def add(self, xml):
        self.parts.append(xml)

    def heading1(self, text, *, page_break=True):
        self.add(para(run(text, bold=True), style="Heading1", align="center", page_break_before=page_break,
                      keep_next=True, rtl=self.rtl))

    def front_heading(self, text):
        """A front-matter heading (declaration, abstract, lists): a new page, not in the table of contents."""
        self.add(para(run(text, bold=True), style="TOCHeading", align="center", page_break_before=True, rtl=self.rtl))

    def figure(self, b):
        from thesis.analysis import charts

        try:
            data = charts.png(b["chart"]) if b.get("chart") else b.get("png", b"")
        except Exception:  # a chart that cannot be drawn leaves its caption and a marker, not a broken file
            data = b""
        size = png_size(data) if data else None
        if size:
            n = len(self.media) + 1
            self.media[f"image{n}.png"] = data
            self.add(para(picture(f"rIdImg{n}", n, size), align="center", keep_next=True))
        else:
            self.add(para(run("[Add: figure]", mark=True), align="center", keep_next=True))
        self.add(para(run(f"{b.get('label', '')}: ", bold=True) + run(b.get("title", "")), style="Caption",
                      align="center", rtl=self.rtl))

    def blocks(self, items):
        for b in items or []:
            if b["type"] == "p":
                self.add(para(_runs(b["runs"]), style="BodyText", align="both" if not self.rtl else None,
                              rtl=self.rtl))
            elif b["type"] == "li":
                marker = f"{b.get('n', 1)}." if b.get("ordered") else "•"
                indent = 720 + 360 * int(b.get("level", 0) or 0)
                self.add(para(run(f"{marker}\t") + _runs(b["runs"]), style="ListText", indent=indent,
                              hanging=360, rtl=self.rtl))
            elif b["type"] == "table":
                self.table_no += 1
                self.add(table(b, self.table_no))
            elif b["type"] == "figure":
                self.figure(b)

    def front_matter(self):
        doc = self.doc
        for key in ("declaration", "approval"):
            part = doc.get(key)
            if part:
                self.front_heading(part["title"])
                self.add(para(_runs(part["runs"]), style="BodyText", align="both" if not self.rtl else None,
                              rtl=self.rtl, spacing_after=600))
                for line in part.get("lines") or []:
                    self.add(para(run(line), spacing_after=360, rtl=self.rtl))
        if doc.get("abstract"):
            self.front_heading(doc["abstract"]["title"])
            self.add(para(_runs(doc["abstract"]["runs"]), style="BodyText", align="both" if not self.rtl else None,
                          rtl=self.rtl))

    def lists(self):
        for key in ("tables", "figures"):
            part = (self.doc.get("lists") or {}).get(key)
            if part and part.get("items"):
                self.front_heading(part["title"])
                for item in part["items"]:
                    self.add(para(run(f"{item['label']}: ", bold=True) + run(item.get("title", "")),
                                  style="ListText", rtl=self.rtl))

    def xml(self):
        doc, f, rtl = self.doc, self.f, self.rtl
        self.add(para("", spacing_after=2400))
        self.add(para(run(doc.get("title", ""), bold=True, size=f["font_size"] + 4, caps=True), align="center",
                      spacing_after=600, rtl=rtl))
        for line in doc.get("front") or []:
            self.add(para(run(line), align="center", spacing_after=240, rtl=rtl))
        self.front_matter()
        self.add(page_break())
        self.add(toc(doc.get("toc_title", "Table of Contents")))
        self.lists()
        numbering = bool(f.get("heading_numbering", True))
        for ch in doc.get("chapters") or []:
            self.heading1(ch.get("label", ""))
            self.add(para(run(ch.get("title", ""), bold=True), style="Title2", align="center", rtl=rtl))
            for s in ch.get("sections") or []:
                heading = f"{s['number']} {s['title']}" if numbering and s.get("number") else s.get("title", "")
                self.add(para(run(heading), style="Heading2", keep_next=True, rtl=rtl))
                self.blocks(s.get("blocks"))
        refs = doc.get("references") or {}
        if refs.get("items"):
            self.heading1(refs.get("title", "References"))
            for item in refs["items"]:
                self.add(para(run(item), style="Reference", indent=720, hanging=720, rtl=rtl))
        for app in doc.get("appendices") or []:
            self.heading1(f"{app['label']}: {app['title']}")
            self.blocks(app.get("blocks"))
        return self.document()

    def document(self):
        f = self.f
        m = twips(f["margins"])
        sect = (f'<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/>'
                f'<w:pgSz w:w="11906" w:h="16838"/>'
                f'<w:pgMar w:top="{m}" w:right="{m}" w:bottom="{m}" w:left="{m}" w:header="708" w:footer="708" '
                f'w:gutter="0"/>'
                f'<w:titlePg/></w:sectPr>')
        return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                f'<w:document xmlns:w="{W_NS}" xmlns:r="{R_NS}" xmlns:wp="{WP_NS}" xmlns:a="{A_NS}" '
                f'xmlns:pic="{PIC_NS}"><w:body>{"".join(self.parts)}{sect}</w:body></w:document>')


def body(doc, f):
    """(document.xml, media) for an assembled document."""
    b = Body(doc, f)
    return b.xml(), b.media


def styles(f):
    font, size, line = _x(f["font"]), int(f["font_size"] * 2), int(240 * f["line_spacing"])

    def style(sid, name, ppr="", rpr="", based="Normal", next_=None, outline=None):
        nxt = f'<w:next w:val="{next_}"/>' if next_ else ""
        out = f'<w:outlineLvl w:val="{outline}"/>' if outline is not None else ""
        return (f'<w:style w:type="paragraph" w:styleId="{sid}"><w:name w:val="{name}"/>'
                f'<w:basedOn w:val="{based}"/>{nxt}<w:qFormat/><w:pPr>{ppr}{out}</w:pPr><w:rPr>{rpr}</w:rPr></w:style>')

    return (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="{W_NS}">'
        f'<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}" '
        f'w:eastAsia="{font}"/><w:sz w:val="{size}"/><w:szCs w:val="{size}"/><w:lang w:val="en-GB"/></w:rPr>'
        f'</w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="{line}" w:lineRule="auto"/>'
        f'</w:pPr></w:pPrDefault></w:docDefaults>'
        f'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
        + style("Heading1", "heading 1", '<w:spacing w:before="240" w:after="120"/>',
                f'<w:b/><w:sz w:val="{size + 4}"/><w:szCs w:val="{size + 4}"/>', next_="Normal", outline=0)
        + style("Title2", "Chapter Title", '<w:spacing w:after="360"/>', f'<w:b/><w:sz w:val="{size + 2}"/>')
        + style("Heading2", "heading 2", '<w:spacing w:before="240" w:after="120"/>',
                f'<w:b/><w:sz w:val="{size}"/>', next_="BodyText", outline=1)
        + style("BodyText", "Body Text")
        + style("ListText", "List Paragraph", '<w:spacing w:after="60"/>')
        + style("Caption", "caption", '<w:spacing w:before="120" w:after="60" w:line="240" w:lineRule="auto"/>',
                f'<w:sz w:val="{size - 2}"/>')
        + style("TableText", "Table Text", '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>',
                f'<w:sz w:val="{size - 2}"/>')
        + style("Reference", "Reference", '<w:spacing w:after="120"/>')
        + style("TOCHeading", "TOC Heading", '<w:spacing w:after="240"/>', f'<w:b/><w:sz w:val="{size + 4}"/>')
        + style("TOC1", "toc 1", '<w:spacing w:after="60"/>', "<w:b/>")
        + style("TOC2", "toc 2", '<w:ind w:left="240"/><w:spacing w:after="40"/>')
        + style("Footer", "footer", '<w:jc w:val="center"/>')
        + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/></w:style></w:styles>'
    )


FOOTER = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="{W_NS}"><w:p><w:pPr>'
          '<w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
          '<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/>'
          '</w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>')

CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Default Extension="png" ContentType="image/png"/>'
    '<Override PartName="/word/document.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    '<Override PartName="/word/styles.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
    '<Override PartName="/word/settings.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
    '<Override PartName="/word/footer1.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    '</Types>'
)
ROOT_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
    'Target="word/document.xml"/>'
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" '
    'Target="docProps/core.xml"/></Relationships>'
)
DOC_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '{images}'
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" '
    'Target="styles.xml"/>'
    '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" '
    'Target="settings.xml"/>'
    '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" '
    'Target="footer1.xml"/></Relationships>'
)
SETTINGS = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="{W_NS}">'
            '<w:updateFields w:val="true"/><w:defaultTabStop w:val="720"/></w:settings>')


def core(title):
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            f'<dc:title>{_x(title)}</dc:title><dc:creator>SORES AI Thesis Agent</dc:creator>'
            f'<dcterms:created xsi:type="dcterms:W3CDTF">{now}</dcterms:created></cp:coreProperties>')


def build(doc):
    """The .docx file for an assembled document, as bytes."""
    f = fmt(doc.get("format"))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CONTENT_TYPES)
        z.writestr("_rels/.rels", ROOT_RELS)
        xml, media = body(doc, f)
        images = "".join(f'<Relationship Id="rIdImg{n}" Type="{IMAGE_REL}" Target="media/{name}"/>'
                         for n, name in enumerate(media, start=1))
        z.writestr("word/_rels/document.xml.rels", DOC_RELS.replace("{images}", images))
        z.writestr("word/document.xml", xml)
        for name, data in media.items():
            z.writestr(f"word/media/{name}", data)
        z.writestr("word/styles.xml", styles(f))
        z.writestr("word/settings.xml", SETTINGS)
        z.writestr("word/footer1.xml", FOOTER)
        z.writestr("docProps/core.xml", core(doc.get("title", "")))
    return buf.getvalue()
