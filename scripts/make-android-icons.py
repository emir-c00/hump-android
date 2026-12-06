"""Android başlatıcı simgeleri, tema simgesi ve açılış görselleri (Playwright ile SVG'den PNG).
Kullanım: python3 scripts/make-android-icons.py   (proje kökünden)"""
import asyncio, os
from playwright.async_api import async_playwright

RES = 'android/app/src/main/res'
PANEL = '#1f1f23'
GLYPH = '''{defs}<path d="M70 392 H470" stroke="{ground}" stroke-opacity="{go}" stroke-width="16" stroke-linecap="round"/>
<path d="M96 380 C80 330 100 286 146 272 C158 214 198 162 252 160 C304 158 330 214 342 252 C352 272 372 274 382 252 C392 228 388 196 396 172 C402 152 418 142 438 146 L464 155 C477 160 476 179 463 183 L434 190 C421 212 423 240 430 264 C438 300 452 342 454 380 Z M424 148 L420 128 L438 144 Z" fill="{fill}"/>{eye}'''
COLOR = dict(defs='<defs><linearGradient id="hg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a78bfa"/><stop offset="0.55" stop-color="#ec4899"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs>', fill='url(#hg)', ground='#f4f4f6', go='.35', eye='<circle cx="442" cy="160" r="7" fill="#1f1f23"/>')
WHITE = dict(defs='', fill='#ffffff', ground='#ffffff', go='1', eye='')
# Oturan deve: kutu x 70–477, y 128–400, merkez (278, 262), köşegen yarıçapı ≈ 230

def glyph(cx, cy, radius, colors):
    s = radius / 230
    return f'<g transform="translate({cx} {cy}) scale({s}) translate(-278 -262)">{GLYPH.format(**colors)}</g>'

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
