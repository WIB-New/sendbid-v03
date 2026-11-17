# -*- coding: utf-8 -*-
"""PROMPT MAÎTRE en .docx — format propre et copiable."""
import re
from docx import Document
from docx.shared import Pt, RGBColor, Cm, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

NAVY = RGBColor(0x12, 0x2A, 0x52)
BLUE = RGBColor(0x0B, 0x5C, 0xAB)
GREY = RGBColor(0x66, 0x66, 0x66)

src = open(r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\PROMPT_REFONTE.md",
           encoding="utf-8").read()
m = re.search(r"```\n(.*?)```\s*$", src, re.S)
body = m.group(1)

doc = Document()
for s in doc.sections:
    s.top_margin = Cm(1.8); s.bottom_margin = Cm(1.8)
    s.left_margin = Cm(2.0); s.right_margin = Cm(2.0)
st = doc.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(10)

def shade(cell, hex_color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)

# Titre
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("PROMPT MAÎTRE — REFONTE SENDBID / PAYBID")
r.bold = True; r.font.size = Pt(18); r.font.color.rgb = NAVY
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run("Instructions complètes à copier intégralement et à donner à l'agent")
r.italic = True; r.font.size = Pt(10); r.font.color.rgb = GREY

# Note d'usage
t = doc.add_table(rows=1, cols=1); t.alignment = WD_TABLE_ALIGNMENT.CENTER
c = t.rows[0].cells[0]; shade(c, "DCE9F7")
c.text = ""
p = c.paragraphs[0]
r = p.add_run("MODE D'EMPLOI : sélectionnez tout le texte encadré ci-dessous "
              "(du début « Tu es un agent… » à la fin « …SF-SB-06. ») et collez-le "
              "comme instruction à l'agent. Le texte est volontairement en police "
              "à chasse fixe pour une copie fidèle.")
r.font.size = Pt(9); r.font.color.rgb = NAVY
doc.add_paragraph()

# Corps du prompt dans un bloc bordé
t = doc.add_table(rows=1, cols=1); t.style = "Table Grid"
c = t.rows[0].cells[0]; shade(c, "F7F9FC")
c.text = ""
first = True
for line in body.split("\n"):
    if first:
        p = c.paragraphs[0]; first = False
    else:
        p = c.add_paragraph()
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.space_before = Pt(0)
    txt = line if line else " "
    run = p.add_run(txt)
    run.font.name = "Consolas"
    run.font.size = Pt(8.5)
    stripped = line.strip("═ ")
    if line.startswith("═══"):
        run.font.color.rgb = BLUE; run.bold = True
    elif stripped and stripped[0].isdigit() and "." in stripped[:4] and line == line.upper():
        run.bold = True; run.font.color.rgb = NAVY
    elif re.match(r"^(MISSION|RÈGLES|VÉRIFICATION|FORMAT|CONTEXTE|COMMENCE)", stripped):
        run.bold = True; run.font.color.rgb = NAVY
for row in t.rows:
    row.cells[0].width = Inches(6.8)

doc.add_paragraph()
p = doc.add_paragraph()
r = p.add_run("Document associé : docs/REFONTE_COMPLETE.docx — présentation de la refonte "
              "(vues + fonctionnalités + statuts) à montrer au responsable.")
r.italic = True; r.font.size = Pt(9); r.font.color.rgb = GREY

doc.save(r"C:\Users\Utilisateur\Desktop\sendbid-v02\docs\PROMPT_REFONTE.docx")
print("OK")
