"""MacroFactor dışa aktarımının PDF çıktısındaki günlük özeti Denge birleştirme dosyasına çevirir.

Kullanım: python3 -I scripts/macrofactor-pdf-to-denge.py MacroFactor.pdf cikti.json
Günlük özet tablosundan: tarih, tartı, kalori, protein, yağ, karbonhidrat.
Uygulamada: Ayarlar → JSON içe aktar → "Kayıtları ekle" (diğer günler, fotoğraflar ve ayarlar değişmez).
"""
import bisect, json, re, sys
import pdfplumber


def cluster(vals, tol=0.6):
    out = []
    for v in sorted(vals):
        if not out or v - out[-1][-1] > tol:
            out.append([v])
        else:
            out[-1].append(v)
    return [sum(c) / len(c) for c in out]

def page_table(page):
    vx = [l['x0'] for l in page.lines if abs(l['x0'] - l['x1']) < 0.3]
    hy = [l['top'] for l in page.lines if abs(l['top'] - l['bottom']) < 0.3]
    xs, ys = cluster(vx), cluster(hy)
    rows = [[[] for _ in range(len(xs) - 1)] for _ in range(len(ys) - 1)]
    for ch in page.chars:
        i = bisect.bisect(ys, (ch['top'] + ch['bottom']) / 2) - 1
        j = bisect.bisect(xs, (ch['x0'] + ch['x1']) / 2) - 1
        if 0 <= i < len(rows) and 0 <= j < len(xs) - 1:
            rows[i][j].append(ch)
    table = []
    for r in rows:
        cells = []
        for cell in r:
            cell.sort(key=lambda c: (round(c['top']), c['x0']))
            text, last = '', None
            for c in cell:
                if last is not None and (abs(c['top'] - last['top']) >= 0.5 or c['x0'] - last['x1'] > c['size'] * 0.18):
                    text += ' '
                text += c['text']
                last = c
            # PDF yazı tipinde "i" harfi boş karakter olarak geliyor
            cells.append(text.replace('\x00', 'i').strip())
        if any(cells):
            table.append(cells)
    return table

def num(s):
    s = (s or '').strip()
    return float(s) if s else None

def iso(d):
    d = d.strip()
    if re.match(r'^\d{4}-\d{2}-\d{2}$', d):
        return d
    m, day, y = d.split('/')
    return f'{y}-{int(m):02d}-{int(day):02d}'


def col(header, name):
    for i, h in enumerate(header):
        if h.lower().startswith(name.lower()):
            return i
    raise KeyError(name)

def main(src, dst):
    with pdfplumber.open(src) as pdf:
        tables = [page_table(p) for p in pdf.pages]
    daily = next(t for t in tables if t and t[0][0] == 'Date' and any(h.startswith('Trend') for h in t[0]))
    h = daily[0]
    c = {k: col(h, k) for k in ['Date', 'Weight (kg)', 'Calories', 'Protein', 'Fat', 'Carbs']}
    logs = {}
    for r in daily[1:]:
        date = iso(r[c['Date']])
        log = {'date': date}
        w = num(r[c['Weight (kg)']])
        if w is not None:
            log['weightKg'] = w
        kcal = num(r[c['Calories']])
        if kcal is not None:
            log['nutrition'] = {
                'status': 'logged', 'calories': round(kcal),
                'protein': num(r[c['Protein']]), 'fat': num(r[c['Fat']]), 'carbs': num(r[c['Carbs']]),
            }
        if len(log) > 1:
            logs[date] = log
    out = {'app': 'denge', 'kind': 'denge-merge', 'version': 1, 'source': 'MacroFactor', 'logs': logs}
    json.dump(out, open(dst, 'w'), ensure_ascii=False, indent=1)
    for d in sorted(logs):
        L = logs[d]
        n = L.get('nutrition', {})
        print(d, 'tartı', L.get('weightKg', '-'), '| kcal', n.get('calories'), '| P', n.get('protein'), 'Y', n.get('fat'), 'K', n.get('carbs'))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
