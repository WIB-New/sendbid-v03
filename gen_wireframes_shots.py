# -*- coding: utf-8 -*-
"""Génère les wireframes HTML avec les VRAIS screenshots de l'app.
Réutilise les données d'écrans de gen_wireframes.py."""
import os, re, sys, html as H
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_wireframes as G

BASE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(BASE, "docs", "wireframes", "shots")


def route_to_png(variant):
    """route -> chemin png relatif, depuis les fichiers de routes + shots."""
    m = {}
    for sub, routes_file in [("authed", f"routes_{variant}.txt"),
                             ("public", f"routes_{variant}_public.txt")]:
        rf = os.path.join(BASE, "frontend", "scripts", routes_file)
        if not os.path.exists(rf):
            continue
        for i, line in enumerate(open(rf, encoding="utf-8")):
            line = line.strip()
            if not line:
                continue
            slug, route = line.split("|")
            png = os.path.join(SHOTS, variant, f"{i+1:02d}_{slug}.png")
            if os.path.exists(png):
                m[route] = os.path.relpath(png, BASE).replace("\\", "/")
    return m


CSS = G.CSS + '''
.wf-phone { width: 300px; }
.wf-shot { width: 100%; border-radius: 18px; border: 6px solid #14213d;
  box-shadow: 0 8px 24px rgba(0,0,0,.18); display:block; background:#0e1730; }
.wf-route { margin-top:10px; text-align:center; font-family:Consolas,monospace; font-size:11px; color:#7a8699; }
'''


def screen_card_img(num, name, route, png, desc, scenario):
    img = (f'<img class="wf-shot" src="{H.escape(png)}" alt="{H.escape(name)}">'
           if png else '<div class="wf-missing">capture non disponible</div>')
    return f'''
<section class="wf-screen">
  <div class="wf-left">
    <div class="wf-num">{num}</div>
    <div class="wf-phone">{img}</div>
    <div class="wf-route">{H.escape(route)}</div>
  </div>
  <div class="wf-right">
    <h3>{H.escape(name)}</h3>
    <div class="wf-col"><div class="wf-label">DESCRIPTION</div><p>{H.escape(desc)}</p></div>
    <div class="wf-col"><div class="wf-label">SCÉNARIO UTILISATEUR</div><p>{H.escape(scenario)}</p></div>
  </div>
</section>'''


def build(title, subtitle, screens, out, shot_map):
    body, num, missing = [], 0, []
    for s in screens:
        num += 1
        name, route, group, blocks = s[0], s[1], s[2], s[3]
        desc = s[4] if len(s) > 4 else ""
        scen = s[5] if len(s) > 5 else G.auto_scenario(name, blocks)
        png = shot_map.get(route)
        if not png:
            missing.append(route)
        body.append(screen_card_img(num, f"{name} — {group}", route, png, desc, scen))
    doc = G.PAGE.format(title=title, sub=subtitle, css=CSS, n=len(screens), body="\n".join(body))
    with open(out, "w", encoding="utf-8") as f:
        f.write(doc)
    print(f"OK {out} — {len(screens)} écrans, {len(screens)-len(missing)} avec capture")
    if missing:
        print("  manquants:", missing[:20])


if __name__ == "__main__":
    build("SENDBID — Écrans réels de l'application",
          "Captures réelles de l'app mobile (version web, viewport iPhone 390×844). Gauche = écran réel, droite = description + scénario utilisateur.",
          G.SENDBID + G.SHARED,
          os.path.join(BASE, "docs", "wireframes", "SENDBID_WIREFRAMES.html"),
          route_to_png("sendbid"))
    build("PAYBID — Écrans réels de l'application",
          "Captures réelles de l'app agent (version web, viewport iPhone 390×844). Gauche = écran réel, droite = description + scénario utilisateur.",
          G.PAYBID + G.SHARED,
          os.path.join(BASE, "docs", "wireframes", "PAYBID_WIREFRAMES.html"),
          route_to_png("paybid"))
