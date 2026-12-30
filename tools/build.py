"""Build the YAM PROJECTS site from projects.json into public/.

    python tools/build.py            the site itself
    python tools/build.py --preview  the same, with search engines told to stay away
    python tools/share.py            the pictures for shared links and the icons, after the texts or the logo change

public/ is what GitHub Pages publishes. Do not serve it from another program while building.

A new project is one entry in "projects": id, accent, status, screen, he and en, with "shots" for up to
two screenshots (without them the wide picture stays in full view). Everything
else follows from it: its own screen, the menu, the side ticks and the number in the opening line.
"world" is the wide picture behind it (images/<world>.webp). Without one the page paints a
background from the accent colour. Pictures may be png, jpg or webp. "app" is for search engines: the system and the
schema.org category of a program; without it the project counts as a website.
"""
import base64
import datetime
import hashlib
import html
import json
import pathlib
import re
import shutil
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
ARROW = '<svg class="ahead" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5m6 6-6-6 6-6"/></svg>'
STATUS = {"he": {"released": "שוחרר", "testing": "בבדיקה", "dev": "בפיתוח"},
          "en": {"released": "Released", "testing": "In testing", "dev": "In development"}}
COUNT = {"he": ["", "פרויקט אחד.", "שני", "שלושה", "ארבעה", "חמישה", "שישה", "שבעה", "שמונה", "תשעה", "עשרה",
                "אחד עשר", "שנים עשר", "שלושה עשר", "ארבעה עשר", "חמישה עשר"],
         "en": ["", "One project.", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
                "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen"]}
TEXT = {
    "he": {"skip": "דילוג לפרויקטים", "top": "לראש הדף", "all": "כל הפרויקטים", "close": "סגירה", "about": "על הסטודיו",
           "support": "תמיכה בפרויקטים", "rail": "ניווט בין הפרויקטים", "open": "לאתר", "projects": "לפרויקטים",
           "other": "English", "visit": "לאתר של {}", "shot": "מסך מתוך {}"},
    "en": {"skip": "Skip to the projects", "top": "back to top", "all": "All projects", "close": "Close", "about": "About the studio",
           "support": "Support the projects", "rail": "Jump between projects", "open": "Visit", "projects": "See the projects",
           "other": "עברית", "visit": "Visit {}", "shot": "A screen from {}"},
}
WIDTH = {"world": 2048, "phone": 720, "square": 1400, "wide": 1700}


INLINE = "document.documentElement.classList.add('js')"  # the one script inside templates/page.html
ICONS = {"icon-192.png": "any", "icon-512.png": "any", "icon-maskable-512.png": "maskable"}


def fail(text):
    sys.exit("build: " + text)


def picture(name, kind, out):
    """Put images/<name>.* into public/ as webp and give its size."""
    done = out / (name + ".webp")
    if done.exists():
        return Image.open(done).size
    found = [p for p in ((ROOT / "images" / (name + e)) for e in (".webp", ".png", ".jpg", ".jpeg")) if p.exists()]
    if not found:
        fail(f"there is no picture images/{name} (webp, png or jpg)")
    image = Image.open(found[0])
    if found[0].suffix == ".webp" and image.width <= WIDTH[kind]:
        shutil.copyfile(found[0], out / (name + ".webp"))
    else:
        image = image.convert("RGB")
        if image.width > WIDTH[kind]:
            image = image.resize((WIDTH[kind], round(image.height * WIDTH[kind] / image.width)), Image.LANCZOS)
        image.save(out / (name + ".webp"), quality=84, method=6)
    return image.size


def check(projects):
    seen = set()
    for p in projects:
        who = p.get("id", "?")
        if not re.fullmatch(r"[a-z][a-z0-9-]*", who) or who in seen | {"start", "about", "menu", "gl"}:
            fail(f"the id '{who}' is taken or is not small latin letters, digits and dashes")
        seen.add(who)
        for key in ("accent", "status", "screen", "he", "en"):
            if not p.get(key):
                fail(f"{who}: '{key}' is missing")
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", p["accent"]):
            fail(f"{who}: accent has to look like #7fa6ff")
        if p["status"] not in STATUS["he"]:
            fail(f"{who}: status is one of {', '.join(STATUS['he'])}")
        if p["screen"] not in ("phone", "square", "wide"):
            fail(f"{who}: screen is phone, square or wide")
        for lang in ("he", "en"):
            for key in ("name", "kind", "text"):
                if not p[lang].get(key):
                    fail(f"{who}: {lang}.{key} is missing")
        if not p["he"].get("url", "").startswith("https://"):
            fail(f"{who}: he.url has to be an https address")


def letters(name):
    n, words = 0, []
    for word in name.split():
        row = ""
        for c in word:
            row += f'<b style="--i:{n}">{html.escape(c)}</b>'
            n += 1
        words.append(f"<span>{row}</span>")
    return " ".join(words)


def world(p, lang, base, out):
    e, t = html.escape, TEXT[lang]
    w = {**p["he"], **p[lang]}
    name = w["name"]
    shots = w.get("shots", p.get("shots", []))[:2]
    images = ""
    for i, shot in reversed(list(enumerate(shots))):
        width, height = picture(shot, p["screen"], out)
        slim = " slim" if i and p["screen"] == "square" and width / height < .85 else ""
        images += (f'<img class="{"back" + slim if i else "front"}" src="{base}{shot}.webp" width="{width}" height="{height}" '
                   f'alt="{"" if i else e(t["shot"].format(name))}" loading="lazy" decoding="async">')
    device = (f'<div class="device {p["screen"]}"><a class="rig" href="{e(w["url"])}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">{images}</a></div>') if images else ""
    back = ""
    if p.get("world"):
        picture(p["world"], "world", out)
        back = f' data-world="{p["world"]}"'
    size = "xlong" if len(name) > 15 else "long" if len(name) > 9 else ""
    way = "ltr" if re.match(r"[A-Za-z0-9]", name) else "rtl"
    return f'''  <section class="world" id="{p["id"]}" data-kind="{p["screen"]}" data-focus="{p.get("focus", .5)}" data-accent="{p["accent"]}"{back} style="--accent:{p["accent"]}"><div class="stick">
    {device}
    <div class="words">
      <p class="kicker"><span>{e(w["kind"])}</span><em>{STATUS[lang][p["status"]]}</em></p>
      <h2 class="{size}"><span class="sr">{e(name)}</span><bdi aria-hidden="true" dir="{way}">{letters(name)}</bdi></h2>
      <p class="say">{e(w["text"])}</p>
      <a class="go" href="{e(w["url"])}" target="_blank" rel="noopener"><span>{e(t["visit"].format(name))}</span>{ARROW}</a>
    </div>
  </div></section>'''


def policy():
    """What the page may load, in the page itself: GitHub Pages cannot send headers.

    The film is fetched whole and played from memory, hence blob:.
    """
    script = base64.b64encode(hashlib.sha256(INLINE.encode()).digest()).decode()
    rules = (f"default-src 'none'; script-src 'self' 'sha256-{script}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
             "font-src 'self'; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'")
    return f'<meta http-equiv="Content-Security-Policy" content="{rules}">'


def for_search(site, named, lang):
    """The same facts for search engines (schema.org)."""
    url, s = site["url"], site[lang]
    maker = {"@id": url + "#person"}
    items = []
    for i, (p, w) in enumerate(named, 1):
        item = {"@type": "SoftwareApplication" if p.get("app") else "WebSite", "name": w["name"], "description": w["text"], "url": w["url"], "author": maker}
        if p.get("app"):
            item |= {"operatingSystem": p["app"][0], "applicationCategory": p["app"][1], "offers": {"@type": "Offer", "price": "0", "priceCurrency": "ILS"}}
        items.append({"@type": "ListItem", "position": i, "item": item})
    graph = [{"@type": "WebSite", "@id": url + "#website", "url": url, "name": "YAM PROJECTS", "alternateName": s["title"].split(" | ")[1],
              "description": s["description"], "inLanguage": lang, "author": maker},
             {"@type": "Person", **maker, "name": s["person"], "url": url, "jobTitle": s["job"], "description": s["about"], "sameAs": [w["url"] for _, w in named]},
             {"@type": "ItemList", "name": "YAM PROJECTS", "itemListElement": items}]
    return json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")


def around(site, out, mark, stamp, preview):
    """Everything beside the two pages: icons, the 404 page and what search engines read."""
    share = ROOT / "images" / "share"
    for f in (*ICONS, "apple-touch-icon.png", "og.jpg", "og-en.jpg"):
        if not (share / f).exists():
            fail(f"images/share/{f} is missing: run tools/share.py")
        shutil.copyfile(share / f, out / f)

    def write(name, text):
        (out / name).write_text(text, encoding="utf-8", newline="\n")

    manifest = {"name": "YAM PROJECTS", "short_name": "YAM", "lang": "he", "dir": "rtl", "start_url": "./", "scope": "./", "display": "standalone",
                "theme_color": "#05080b", "background_color": "#05080b",
                "icons": [{"src": f, "sizes": "x".join([re.search(r"\d+", f)[0]] * 2), "type": "image/png", "purpose": use} for f, use in ICONS.items()]}
    write("site.webmanifest", json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    write("404.html", (ROOT / "templates" / "404.html").read_text(encoding="utf-8").format(
        csp=policy(), he=site["he"]["missing"], en=site["en"]["missing"], mark=mark, stamp=stamp))
    url, today = site["url"], datetime.date.today().isoformat()
    write("robots.txt", "User-agent: *\nDisallow: /\n" if preview else f"User-agent: *\nAllow: /\nSitemap: {url}sitemap.xml\n")
    other = "".join(f'<xhtml:link rel="alternate" hreflang="{code}" href="{url}{path}"/>' for code, path in (("he", ""), ("en", "en/"), ("x-default", "")))
    write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
          + "".join(f"  <url><loc>{url}{path}</loc><lastmod>{today}</lastmod>{other}</url>\n" for path in ("", "en/")) + "</urlset>\n")
    if site.get("search_console"):
        write(site["search_console"] + ".html", f"google-site-verification: {site['search_console']}.html")


def counted(n, lang):
    if n == 1:
        return COUNT[lang][1]
    word = COUNT[lang][n] if n < len(COUNT[lang]) else str(n)
    return f"{word} פרויקטים." if lang == "he" else f"{word} projects."


def build(data, out, preview=False):
    check(data["projects"])
    if out.exists():
        shutil.rmtree(out)
    (out / "en").mkdir(parents=True)
    stamp = hashlib.sha256()
    for f in sorted((ROOT / "static").iterdir()):
        shutil.copyfile(f, out / f.name)
        stamp.update(f.read_bytes())
    e, site, projects = html.escape, data["site"], data["projects"]
    template = (ROOT / "templates" / "page.html").read_text(encoding="utf-8")
    mark = re.sub(r"<rect[^>]*/>", "", (ROOT / "static" / "logo.svg").read_text(encoding="utf-8").strip())
    mark = mark.replace(' xmlns="http://www.w3.org/2000/svg"', ' aria-hidden="true"').replace("#eef2f1", "currentColor")
    for lang in ("he", "en"):
        s, base = site[lang], "" if lang == "he" else "../"
        named = [(p, {**p["he"], **p[lang]}) for p in projects]
        page = template.format(
            lang=lang, dir="rtl" if lang == "he" else "ltr", title=e(s["title"]), csp=policy(), data=for_search(site, named, lang),
            locale="he_IL" if lang == "he" else "en_US", share="og.jpg" if lang == "he" else "og-en.jpg", description=e(s["description"]),
            robots='<meta name="robots" content="noindex">\n' if preview else "", url=site["url"],
            canonical=site["url"] + ("" if lang == "he" else "en/"), base=base, stamp=stamp.hexdigest()[:10],
            t=TEXT[lang], mark=mark, arrow=ARROW, donate=site["donate"], count=len(projects), first=projects[0]["id"],
            other="en/" if lang == "he" else "../", other_lang="en" if lang == "he" else "he",
            menu="".join(f'<li><a href="{e(w["url"])}" target="_blank" rel="noopener"><bdi>{e(w["name"])}</bdi><small>{e(w["kind"])}</small></a></li>' for _, w in named),
            rail="".join(f'<a href="#{p["id"]}"><i></i><span>{e(w["name"])}</span></a>' for p, w in named),
            headline="<br>".join(map(e, s["headline"])), lead=e(s["lead"]), counted=counted(len(projects), lang), under=e(s["under"]),
            worlds="\n".join(world(p, lang, base, out) for p in projects), about=e(s["about"]),
            values="".join(f"<article><h3>{e(a)}</h3><p>{e(b)}</p></article>" for a, b in s["values"]),
            ending="<br>".join(map(e, s["ending"])))
        (out / ("index.html" if lang == "he" else "en/index.html")).write_text(page, encoding="utf-8", newline="\n")
    around(site, out, mark, stamp.hexdigest()[:10], preview)
    print(f"built {len(projects)} projects in Hebrew and English: {out}")


if __name__ == "__main__":
    build(json.loads((ROOT / "projects.json").read_text(encoding="utf-8")), ROOT / "public", "--preview" in sys.argv)
