"""Android başlatıcı simgeleri, tema simgesi ve açılış görselleri (Playwright ile SVG'den PNG).
Kullanım: python3 scripts/make-android-icons.py   (proje kökünden)"""
import asyncio, os
from playwright.async_api import async_playwright

RES = 'android/app/src/main/res'
PANEL = '#1f1f23'
GLYPH = '''
<path d="M256 152 V372" stroke="{v}" stroke-width="26" stroke-linecap="round"/>
<path d="M190 380 H322" stroke="{v}" stroke-width="26" stroke-linecap="round"/>
<path d="M104 176 H408" stroke="{b}" stroke-width="26" stroke-linecap="round"/>
<path d="M136 176 L88 270 M136 176 L184 270 M376 176 L328 270 M376 176 L424 270" stroke="{s}" stroke-width="9" stroke-linecap="round"/>
<path d="M72 266 A64 64 0 0 0 200 266 Z" fill="{l}"/>
<path d="M312 266 A64 64 0 0 0 440 266 Z" fill="{r}"/>'''
COLOR = dict(v='#9c81f7', b='#f4f4f6', s='#a1a1aa', l='#c6b3ff', r='#7b56d8')
WHITE = dict(v='#ffffff', b='#ffffff', s='#ffffff', l='#ffffff', r='#ffffff')
# Simgenin kapladığı kutu (512 birim): x 72–440, y 139–393, merkez (256, 266), köşegen yarıçapı ≈ 223,6

def glyph(cx, cy, radius, colors):
    s = radius / 223.6
    return f'<g transform="translate({cx} {cy}) scale({s}) translate(-256 -266)">{GLYPH.format(**colors)}</g>'

def svg(w, h, body, bg=None):
    rect = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{rect}{body}</svg>'

DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

async def render(page, markup, w, h, path, transparent=True):
    await page.set_viewport_size({'width': w, 'height': h})
    await page.set_content(f'<html><body style="margin:0;background:transparent">{markup}</body></html>')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    await page.locator('svg').screenshot(path=path, omit_background=transparent)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await b.new_page(device_scale_factor=1)
        for name, d in DENS.items():
            fg = round(108 * d)
            # Uyarlanabilir simge ön katmanı: 108 dp tuval, görünür güvenli alan çapı 66 dp
            await render(page, svg(fg, fg, glyph(fg / 2, fg / 2, fg * 30 / 108, COLOR)), fg, fg, f'{RES}/mipmap-{name}/ic_launcher_foreground.png')
            await render(page, svg(fg, fg, glyph(fg / 2, fg / 2, fg * 30 / 108, WHITE)), fg, fg, f'{RES}/mipmap-{name}/ic_launcher_monochrome.png')
            ic = round(48 * d)
            r = ic * 0.22
            sq = f'<rect width="{ic}" height="{ic}" rx="{r}" fill="{PANEL}"/>' + glyph(ic / 2, ic / 2, ic * 0.36, COLOR)
            await render(page, svg(ic, ic, sq), ic, ic, f'{RES}/mipmap-{name}/ic_launcher.png')
            rd = f'<circle cx="{ic/2}" cy="{ic/2}" r="{ic/2}" fill="{PANEL}"/>' + glyph(ic / 2, ic / 2, ic * 0.33, COLOR)
            await render(page, svg(ic, ic, rd), ic, ic, f'{RES}/mipmap-{name}/ic_launcher_round.png')
        # Eski Android sürümleri için açılış görselleri: siyah zemin, ortada simge
        for root, _, files in os.walk(RES):
            for f in files:
                if f == 'splash.png':
                    path = os.path.join(root, f)
                    from PIL import Image
                    w, h = Image.open(path).size
                    m = min(w, h)
                    body = f'<rect x="{w/2-m*0.16}" y="{h/2-m*0.16}" width="{m*0.32}" height="{m*0.32}" rx="{m*0.07}" fill="{PANEL}"/>' + glyph(w / 2, h / 2, m * 0.115, COLOR)
                    await render(page, svg(w, h, body, '#000000'), w, h, path, transparent=False)
        await b.close()

asyncio.run(main())
