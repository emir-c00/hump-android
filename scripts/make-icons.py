"""SVG ikonlardan PNG üretir (Playwright + Chromium). Kullanım: python3 scripts/make-icons.py"""
import pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent / "public" / "icons"
jobs = [("icon.svg", "icon-192.png", 192), ("icon.svg", "icon-512.png", 512),
        ("maskable.svg", "maskable-512.png", 512), ("icon.svg", "apple-touch-icon.png", 180)]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for src, out, size in jobs:
        svg = (root / src).read_text()
        page = browser.new_page(viewport={"width": size, "height": size})
        page.set_content(f'<html><body style="margin:0;background:transparent">'
                         f'<div style="width:{size}px;height:{size}px">{svg.replace("<svg ", f"<svg width=\"{size}\" height=\"{size}\" ", 1)}</div></body></html>')
        page.screenshot(path=str(root / out), omit_background=True, clip={"x": 0, "y": 0, "width": size, "height": size})
        page.close()
    browser.close()
print("ok")
