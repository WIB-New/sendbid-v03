"""Convertit tous les .md de docs/livraison/ en .docx (même style que convert_md_to_docx.py)."""
import re
import sys
from pathlib import Path
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

SRC_DIR = Path(__file__).parent / "livraison"

BRAND = RGBColor(0x54, 0x28, 0x0F)
NAVY = RGBColor(0x02, 0x2A, 0x6B)
GRAY = RGBColor(0x64, 0x74, 0x8B)


def add_shading(cell, color_hex: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color_hex)
    tc_pr.append(shd)


def parse_inline(paragraph, text: str):
    parts = re.split(r"(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)", text)
    for p in parts:
        if not p:
            continue
        if p.startswith("**") and p.endswith("**"):
            run = paragraph.add_run(p[2:-2])
            run.bold = True
        elif p.startswith("`") and p.endswith("`"):
            run = paragraph.add_run(p[1:-1])
            run.font.name = "Consolas"
            run.font.color.rgb = BRAND
            run.font.size = Pt(9)
        elif p.startswith("_") and p.endswith("_"):
            run = paragraph.add_run(p[1:-1])
            run.italic = True
        else:
            paragraph.add_run(p)


def parse_md_table(lines, i):
    header = [c.strip() for c in lines[i].strip("|").split("|")]
    if i + 1 >= len(lines) or not re.match(r"^\|[\s:\-|]+\|$", lines[i + 1].strip()):
        return None, i
    i += 2
    rows = [header]
    while i < len(lines) and lines[i].strip().startswith("|"):
        row = [c.strip() for c in lines[i].strip("|").split("|")]
        if len(row) == len(header):
            rows.append(row)
        i += 1
    return rows, i


def render(src: Path, dst: Path):
    doc = Document()
    for section in doc.sections:
        section.page_height = Cm(29.7)
        section.page_width = Cm(21)
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        section.left_margin = Cm(1.8)
        section.right_margin = Cm(1.8)

    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(11)

    lines = src.read_text(encoding="utf-8").split("\n")
    i = 0
    in_code = False
    code_buf = []
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        # Bloc de code ```
        if stripped.startswith("```"):
            if not in_code:
                in_code = True
                code_buf = []
            else:
                in_code = False
                p = doc.add_paragraph()
                run = p.add_run("\n".join(code_buf))
                run.font.name = "Consolas"
                run.font.size = Pt(8)
                run.font.color.rgb = GRAY
                p.paragraph_format.left_indent = Cm(0.4)
            i += 1
            continue
        if in_code:
            code_buf.append(line)
            i += 1
            continue

        if stripped.startswith("# ") and not stripped.startswith("##"):
            h = doc.add_paragraph()
            h.alignment = WD_ALIGN_PARAGRAPH.LEFT
            run = h.add_run(stripped[2:])
            run.bold = True
            run.font.size = Pt(20)
            run.font.color.rgb = BRAND
            i += 1
            continue
        if stripped.startswith("## "):
            h = doc.add_paragraph()
            run = h.add_run(stripped[3:])
            run.bold = True
            run.font.size = Pt(15)
            run.font.color.rgb = NAVY
            i += 1
            continue
        if stripped.startswith("### "):
            h = doc.add_paragraph()
            run = h.add_run(stripped[4:])
            run.bold = True
            run.font.size = Pt(12)
            run.font.color.rgb = BRAND
            i += 1
            continue
        if stripped.startswith("> "):
            para = doc.add_paragraph()
            para.paragraph_format.left_indent = Cm(0.6)
            parse_inline(para, stripped[2:])
            for r in para.runs:
                r.italic = True
                r.font.color.rgb = GRAY
            i += 1
            continue
        if stripped == "---":
            doc.add_paragraph().add_run("─" * 80).font.color.rgb = RGBColor(0xE2, 0xE8, 0xF0)
            i += 1
            continue
        if stripped.startswith("|") and (i + 1 < len(lines) and re.match(r"^\|[\s:\-|]+\|$", lines[i + 1].strip())):
            rows, i = parse_md_table(lines, i)
            if rows:
                t = doc.add_table(rows=len(rows), cols=len(rows[0]))
                t.style = "Light Grid Accent 1"
                for j, cell_text in enumerate(rows[0]):
                    cell = t.rows[0].cells[j]
                    cell.text = ""
                    p = cell.paragraphs[0]
                    r = p.add_run(cell_text)
                    r.bold = True
                    r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                    r.font.size = Pt(10)
                    add_shading(cell, "022A6B")
                for ri in range(1, len(rows)):
                    for cj, cell_text in enumerate(rows[ri]):
                        cell = t.rows[ri].cells[cj]
                        cell.text = ""
                        p = cell.paragraphs[0]
                        parse_inline(p, cell_text)
                        for run in p.runs:
                            run.font.size = Pt(9)
                doc.add_paragraph()
            continue
        m = re.match(r"^(\d+)\.\s+(.+)$", stripped)
        if m:
            p = doc.add_paragraph(style="List Number")
            parse_inline(p, m.group(2))
            i += 1
            continue
        if stripped.startswith("- ") or stripped.startswith("* "):
            p = doc.add_paragraph(style="List Bullet")
            parse_inline(p, stripped[2:])
            i += 1
            continue
        if stripped:
            p = doc.add_paragraph()
            parse_inline(p, stripped)
        else:
            doc.add_paragraph()
        i += 1

    doc.save(dst)
    print(f"OK  {dst.name}  ({dst.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    for md in sorted(SRC_DIR.glob("*.md")):
        render(md, md.with_suffix(".docx"))
