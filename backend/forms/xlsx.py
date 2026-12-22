"""A minimal Excel (.xlsx) writer using only the standard library.

An .xlsx file is a zip of a few XML parts. One worksheet, a bold frozen header row and
column widths is all the responses export needs, so we write those parts directly instead
of adding a dependency. Text is written as inline strings and numbers as plain values, never
as formulas, so a respondent's "=HYPERLINK(...)" answer stays plain text.
"""

import io
import re
import zipfile
from xml.sax.saxutils import escape

# Characters XML 1.0 does not allow (Excel refuses the whole file if one slips in).
_ILLEGAL = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")
_SHEET_NAME_BAD = re.compile(r"[\[\]:*?/\\]")
MAX_CELL = 32767  # Excel's limit per cell

_CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>"""

_ROOT_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>"""

_WORKBOOK_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"""

# Style 0: normal, wraps. Style 1: bold header on a light blue fill.
_STYLES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEFC"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>"""


def _col(n):
    """0 -> A, 25 -> Z, 26 -> AA."""
    name = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        name = chr(65 + r) + name
    return name


def _text(value):
    text = "" if value is None else str(value)
    return escape(_ILLEGAL.sub("", text)[:MAX_CELL])


def sheet_name(title):
    name = _SHEET_NAME_BAD.sub(" ", title or "").strip().strip("'")[:31].strip()
    return name or "Responses"


def build_xlsx(header, rows, *, title="Responses"):
    """Bytes of a workbook with one sheet: `header` in a bold frozen first row, then `rows`."""
    widths = [min(60, max(10, len(str(h)) + 2)) for h in header]
    for row in rows[:200]:  # enough rows to size the columns sensibly
        for i, v in enumerate(row[: len(widths)]):
            longest = max((len(part) for part in str(v or "").split("\n")), default=0)
            widths[i] = min(60, max(widths[i], longest + 2))

    out = io.StringIO()
    out.write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n')
    out.write('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">')
    out.write('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>')
    out.write("<cols>")
    for i, w in enumerate(widths):
        out.write(f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>')
    out.write("</cols><sheetData>")
    for r, row in enumerate([header, *rows], start=1):
        style = ' s="1"' if r == 1 else ""
        out.write(f'<row r="{r}">')
        for c, value in enumerate(row):
            if value is None or value == "":
                continue
            if r > 1 and isinstance(value, (int, float)) and not isinstance(value, bool):
                out.write(f'<c r="{_col(c)}{r}"><v>{value}</v></c>')  # a real number Excel can sum and average
                continue
            out.write(f'<c r="{_col(c)}{r}" t="inlineStr"{style}><is><t xml:space="preserve">{_text(value)}</t></is></c>')
        out.write("</row>")
    out.write("</sheetData>")
    if rows:
        out.write(f'<autoFilter ref="A1:{_col(len(header) - 1)}{len(rows) + 1}"/>')
    out.write("</worksheet>")

    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'<sheets><sheet name="{escape(sheet_name(title), {chr(34): "&quot;"})}" sheetId="1" r:id="rId1"/></sheets>'
        + (f'<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'{escape(sheet_name(title).replace(chr(39), chr(39) * 2))}\'!$A$1:${_col(len(header) - 1)}${len(rows) + 1}</definedName></definedNames>' if rows else "")
        + "</workbook>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", _CONTENT_TYPES)
        z.writestr("_rels/.rels", _ROOT_RELS)
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/_rels/workbook.xml.rels", _WORKBOOK_RELS)
        z.writestr("xl/styles.xml", _STYLES)
        z.writestr("xl/worksheets/sheet1.xml", out.getvalue())
    return buf.getvalue()
