"""Draw what is seen outside the site: the pictures of shared links and the icons, into images/share/.

    python tools/share.py

Run it after the opening line, the projects or the logo change, and then tools/build.py. A real
browser (Chrome or Edge, without a window) draws them, because Pillow cannot lay out Hebrew here.
"""
import html
import json
import os
import pathlib
import re
import subprocess
import tempfile

from PIL import Image

from build import ROOT, fail

OUT = ROOT / "images" / "share"
BROWSERS = [pathlib.Path(os.environ.get(a, "")) / b for a, b in (
    ("ProgramFiles", "Google/Chrome/Application/chrome.exe"), ("LOCALAPPDATA", "Google/Chrome/Application/chrome.exe"),
    ("ProgramFiles(x86)", "Microsoft/Edge/Application/msedge.exe"))]


def draw(page, width, height):
    browser = next((b for b in BROWSERS if b.exists()), None) or fail("this needs Chrome or Edge")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        folder = pathlib.Path(folder)
        (folder / "page.html").write_text(page, encoding="utf-8")
        subprocess.run([browser, "--headless=new", "--hide-scrollbars", "--no-first-run", "--allow-file-access-from-files", "--force-device-scale-factor=1",
                        f"--window-size={width},{height}", "--virtual-time-budget=3000", f"--user-data-dir={folder / 'profile'}",
                        f"--screenshot={folder / 'page.png'}", (folder / "page.html").as_uri()], check=True, capture_output=True, timeout=90)
        with Image.open(folder / "page.png") as image:
            return image.convert("RGB")


def main():
    data = json.loads((ROOT / "projects.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    logo = (ROOT / "static" / "logo.svg").read_text(encoding="utf-8")
    template = (ROOT / "templates" / "share.html").read_text(encoding="utf-8")
    for lang, name in (("he", "og.jpg"), ("en", "og-en.jpg")):
        names = [{**p["he"], **p[lang]}["name"] for p in data["projects"]][:7]
        page = template.format(lang=lang, dir="rtl" if lang == "he" else "ltr", root=ROOT.as_uri(), mark=logo,
                               headline=html.escape(" ".join(data["site"][lang]["headline"])),
                               names=" · ".join(f"<bdi>{html.escape(n)}</bdi>" for n in names))
        draw(page, 1200, 630).save(OUT / name, quality=90, optimize=True, progressive=True)
    square = re.sub(r' rx="\\d+"', "", (ROOT / "static" / "mark.svg").read_text(encoding="utf-8"))
    show = '<body style="margin:0;background:#05080b"><style>svg{{display:block;width:1024px;height:1024px;transform:scale({})}}</style>{}'
    full = draw(show.format(1, square), 1024, 1024)
    safe = draw(show.format(.8, square), 1024, 1024)  # systems cut the maskable one to any shape
    for name, image, size in (("icon-192.png", full, 192), ("icon-512.png", full, 512), ("icon-maskable-512.png", safe, 512), ("apple-touch-icon.png", full, 180)):
        image.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
    print("drawn:", ", ".join(sorted(f.name for f in OUT.iterdir())))


if __name__ == "__main__":
    main()
