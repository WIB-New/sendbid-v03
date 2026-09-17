"""
Convertit /app/docs/OPERATIONS_AGENCE_VS_AGENT.md en .docx via python-docx.

Ne dépend pas de pandoc — parseur Markdown "assez bon" ciblé pour le doc en cours :
- Titres # / ## / ###
- Blockquotes >
- Tables Markdown |...|
- Listes numérotées / à puces
- Emphase **gras** _italique_ (approximation)
- Paragraphes normaux
"""
import re
from pathlib import Path
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

SRC = Path("/app/docs/OPERATIONS_AGENCE_VS_AGENT.md")
DST = Path("/app/docs/OPERATIONS_AGENCE_VS_AGENT.docx")

BRAND = RGBColor(0x54, 0x28, 0x0F)  # marron Paybid
NAVY = RGBColor(0x02, 0x2A, 0x6B)   # bleu Sendbid
GRAY = RGBColor(0x64, 0x74, 0x8B)


def add_hyperlink(paragraph, text):
    # Simple text run (pas de vrais liens ici)
    r = paragraph.add_run(text)
    r.font.name = "Consolas"
    r.font.size = Pt(9)
    return r


def add_shading(cell, color_hex: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color_hex)
    tc_pr.append(shd)


def parse_inline(run_container, text: str):
    """Rendu inline : **gras**, _italique_, `code`, ✅❌."""
    # Split par groupes tout en préservant les emojis
    parts = re.split(r"(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)", text)
    for p in parts:
        if not p:
            continue
        if p.startswith("**") and p.endswith("**"):
            run = run_container.add_run(p[2:-2])
            run.bold = True
        elif p.startswith("`") and p.endswith("`"):
            run = run_container.add_run(p[1:-1])
            run.font.name = "Consolas"
            run.font.color.rgb = BRAND
            run.font.size = Pt(9)
        elif p.startswith("_") and p.endswith("_"):
            run = run_container.add_run(p[1:-1])
            run.italic = True
        else:
            run_container.add_run(p)


def parse_md_table(lines, i):
    """Parse une table Markdown. Retourne (rows: list[list[str]], next_index)."""
    header = [c.strip() for c in lines[i].strip("|").split("|")]
    # ligne de séparation ---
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


def render():
    doc = Document()
    # Page A4 en marges classiques
    for section in doc.sections:
        section.page_height = Cm(29.7)
        section.page_width = Cm(21)
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        section.left_margin = Cm(1.8)
        section.right_margin = Cm(1.8)

    # Style de base
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(11)

    text = SRC.read_text(encoding="utf-8")
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        # Titre H1
        if stripped.startswith("# ") and not stripped.startswith("##"):
            h = doc.add_paragraph()
            h.alignment = WD_ALIGN_PARAGRAPH.LEFT
            run = h.add_run(stripped[2:])
            run.bold = True
            run.font.size = Pt(20)
            run.font.color.rgb = BRAND
            i += 1
            continue

        # H2
        if stripped.startswith("## "):
            h = doc.add_paragraph()
            run = h.add_run(stripped[3:])
            run.bold = True
            run.font.size = Pt(15)
            run.font.color.rgb = NAVY
            i += 1
            continue

        # H3
        if stripped.startswith("### "):
            h = doc.add_paragraph()
            run = h.add_run(stripped[4:])
            run.bold = True
            run.font.size = Pt(12)
            run.font.color.rgb = BRAND
            i += 1
            continue

        # Blockquote
        if stripped.startswith("> "):
            para = doc.add_paragraph()
            para.paragraph_format.left_indent = Cm(0.6)
            parse_inline(para, stripped[2:])
            for r in para.runs:
                r.italic = True
                r.font.color.rgb = GRAY
            i += 1
            continue

        # Séparateur ---
        if stripped == "---":
            doc.add_paragraph().add_run("─" * 80).font.color.rgb = RGBColor(0xE2, 0xE8, 0xF0)
            i += 1
            continue

        # Table
        if stripped.startswith("|") and (i + 1 < len(lines) and re.match(r"^\|[\s:\-|]+\|$", lines[i + 1].strip())):
            rows, i = parse_md_table(lines, i)
            if rows:
                t = doc.add_table(rows=len(rows), cols=len(rows[0]))
                t.style = "Light Grid Accent 1"
                # Header
                for j, cell_text in enumerate(rows[0]):
                    cell = t.rows[0].cells[j]
                    cell.text = ""
                    p = cell.paragraphs[0]
                    r = p.add_run(cell_text)
                    r.bold = True
                    r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                    r.font.size = Pt(10)
                    add_shading(cell, "54280F")
                # Body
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

        # Liste numérotée "1." etc
        m = re.match(r"^(\d+)\.\s+(.+)$", stripped)
        if m:
            p = doc.add_paragraph(style="List Number")
            parse_inline(p, m.group(2))
            i += 1
            continue

        # Liste à puces "-" "*"
        if stripped.startswith("- ") or stripped.startswith("* "):
            p = doc.add_paragraph(style="List Bullet")
            parse_inline(p, stripped[2:])
            i += 1
            continue

        # Paragraphe normal
        if stripped:
            p = doc.add_paragraph()
            parse_inline(p, stripped)
        else:
            # ligne vide
            doc.add_paragraph()
        i += 1

    doc.save(DST)
    print(f"✅ DOCX créé : {DST}  ({DST.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    render()
