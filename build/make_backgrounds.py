# Lager bakgrunnsmotivene til Nordmail (SVG). Kjør: python3 build/make_backgrounds.py
import random, math, os
W, H = 2560, 1440
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'bg')
STEP = 6

def keypoints(seed, n, base, hmin, hmax, x0=-80, x1=W + 80):
    """Annenhver topp og dal, med skarpe topper."""
    r = random.Random(seed); pts = []
    m = 2 * n; step = (x1 - x0) / m
    xs = [x0] + [x0 + step * (k + r.uniform(0.3, 0.7)) for k in range(1, m)] + [x1]
    for i, x in enumerate(xs):
        if i % 2 == 1: pts.append((x, base - r.uniform(hmin, hmax)))          # topp
        else: pts.append((x, base - r.uniform(0.15, 0.45) * hmin))            # dal
    return pts

def ridge(seed, keys):
    """Kam med små ujevnheter mellom nøkkelpunktene. Returnerer y for hver x (STEP)."""
    r = random.Random(seed + 100)
    seg = keys[:]
    disp = 22
    for _ in range(6):
        new = [seg[0]]
        for (a, b), (c, d) in zip(seg, seg[1:]):
            new += [((a + c) / 2, (b + d) / 2 + r.uniform(-disp, disp)), (c, d)]
        seg = new; disp *= 0.55
    ys = []
    j = 0
    for x in range(0, W + STEP, STEP):
        while j < len(seg) - 2 and seg[j + 1][0] < x: j += 1
        (a, b), (c, d) = seg[j], seg[j + 1]
        t = 0 if c == a else min(1, max(0, (x - a) / (c - a)))
        ys.append(b + (d - b) * t)
    return ys

def path_from(ys, bottom):
    return 'M0,%d ' % bottom + ' '.join(f'L{i * STEP},{y:.1f}' for i, y in enumerate(ys)) + f' L{W},{bottom} Z'

def snow(seed, ys, base, line, frac):
    """Snø fra kammen og ned: tykkelsen følger høyden over snøgrensen, med renner nedover."""
    r = random.Random(seed + 200)
    # glatt støy
    noise = []; v = 0
    for _ in ys: v = v * 0.85 + r.uniform(-1, 1) * 0.15; noise.append(v)
    gullies = [0.0] * len(ys)
    for _ in range(len(ys) // 14):
        c = r.randrange(len(ys)); w = r.randint(3, 7); depth = r.uniform(12, 48)
        for k in range(-w, w + 1):
            if 0 <= c + k < len(ys): gullies[c + k] = max(gullies[c + k], depth * (1 - abs(k) / (w + 1)))
    top, bottom = [], []
    for i, y in enumerate(ys):
        above = line - y                     # hvor høyt over snøgrensen kammen er
        th = max(0, above) * frac * (1 + 1.2 * noise[i]) + (gullies[i] if above > 30 else 0)
        top.append(y - 2); bottom.append(y + th)
    pts = ' '.join(f'L{i * STEP},{y:.1f}' for i, y in enumerate(top))
    back = ' '.join(f'L{i * STEP},{y:.1f}' for i, y in reversed(list(enumerate(bottom))))
    return 'M0,%.1f ' % top[0] + pts + ' ' + back + ' Z'

def shadows(keys, base):
    """Skyggeside: fra hver topp ned mot dalen til høyre."""
    out = []
    for (xa, ya), (xb, yb) in zip(keys, keys[1:]):
        if yb > ya:  # xa er en topp, xb er dal til høyre
            out.append(f'M{xa:.0f},{ya:.0f} L{xb:.0f},{yb:.0f} L{xb + 40:.0f},{base + 200:.0f} L{xa + (xb - xa) * 0.15:.0f},{base + 200:.0f} Z')
    return ' '.join(out)

def layer(i, L, pid):
    keys = keypoints(L['seed'], L['n'], L['base'], L['hmin'], L['hmax'])
    ys = ridge(L['seed'], keys)
    bottom = L.get('bottom', H)
    d = path_from(ys, bottom)
    cid = f'{pid}{i}'
    defs = (f'<clipPath id="{cid}c"><path d="{d}"/></clipPath>'
            f'<linearGradient id="{cid}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{L["rock"][0]}"/><stop offset="1" stop-color="{L["rock"][1]}"/></linearGradient>')
    body = f'<path d="{d}" fill="url(#{cid}g)"/>'
    inner = f'<path d="{shadows(keys, L["base"])}" fill="{L["shadow"]}" opacity="{L.get("so", 0.28)}"/>'
    if L.get('snow'):
        inner += f'<path d="{snow(L["seed"], ys, L["base"], L["line"], L.get("frac", 0.45))}" fill="{L["snow"]}"/>'
        # snøen på skyggesiden er blåere
        inner += f'<path d="{shadows(keys, L["base"])}" fill="{L["snowshade"]}" opacity="0.32" clip-path="url(#{cid}s)"/>'
        defs += f'<clipPath id="{cid}s"><path d="{snow(L["seed"], ys, L["base"], L["line"], L.get("frac", 0.45))}"/></clipPath>'
    body += f'<g clip-path="url(#{cid}c)">{inner}</g>'
    if L.get('haze'):
        body += f'<rect y="{L["base"] - 40}" width="{W}" height="{bottom - L["base"] + 40}" fill="url(#{pid}haze)" />'
    return defs, body

def stars(seed, n, ymax):
    r = random.Random(seed)
    return ''.join(f'<circle cx="{r.uniform(0, W):.0f}" cy="{r.uniform(0, ymax):.0f}" r="{r.choice([0.6, 0.9, 1.2, 1.6])}" fill="#fff" opacity="{r.uniform(0.25, 0.9):.2f}"/>' for _ in range(n))

def build(name, sky_defs, sky_body, layers, extra_before='', extra_after='', haze=None):
    defs, body = [sky_defs], [sky_body, extra_before]
    if haze: defs.append(f'<linearGradient id="{name}haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{haze}" stop-opacity="0"/><stop offset="1" stop-color="{haze}" stop-opacity="0.35"/></linearGradient>')
    for i, L in enumerate(layers):
        d, b = layer(i, L, name); defs.append(d); body.append(b)
    body.append(extra_after)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMax slice"><defs>{"".join(defs)}</defs>{"".join(body)}</svg>'
    open(os.path.join(OUT, name + '.svg'), 'w').write(svg)
    return body

NIGHT_SKY = ('<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0d1d"/><stop offset="0.5" stop-color="#1a1e40"/><stop offset="0.8" stop-color="#363b78"/><stop offset="1" stop-color="#5a5ea6"/></linearGradient>'
             '<radialGradient id="glow" cx="0.7" cy="0.7" r="0.55"><stop offset="0" stop-color="#8b8ff8" stop-opacity="0.32"/><stop offset="1" stop-color="#8b8ff8" stop-opacity="0"/></radialGradient>')
DAY_SKY = ('<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#aebff5"/><stop offset="0.55" stop-color="#dbe2ff"/><stop offset="1" stop-color="#f6f2ff"/></linearGradient>'
           '<radialGradient id="glow" cx="0.76" cy="0.3" r="0.4"><stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>')

def fjell_layers(night):
    if night:
        return [
            dict(seed=1, n=7, base=900, hmin=170, hmax=330, rock=('#454b8c', '#2c3165'), snow='#cdd1f7', snowshade='#6b70b8', shadow='#141735', line=840, frac=0.55, haze='#5a5ea6'),
            dict(seed=2, n=5, base=1080, hmin=250, hmax=470, rock=('#30356c', '#1c2047'), snow='#e4e7ff', snowshade='#7a80c8', shadow='#0d1030', line=900, frac=0.5, so=0.34, haze='#3a3f7a'),
            dict(seed=3, n=4, base=1290, hmin=300, hmax=560, rock=('#20244c', '#111430'), snow='#f3f5ff', snowshade='#8a90d8', shadow='#07091c', line=1060, frac=0.42, so=0.4),
            dict(seed=4, n=6, base=1440, hmin=90, hmax=220, rock=('#131632', '#0a0c1e'), shadow='#000', so=0.3),
        ]
    return [
        dict(seed=1, n=7, base=900, hmin=170, hmax=330, rock=('#b9bfea', '#a3aade'), snow='#ffffff', snowshade='#c3c9f2', shadow='#7f87c9', line=840, frac=0.55, so=0.22, haze='#f2f0ff'),
        dict(seed=2, n=5, base=1080, hmin=250, hmax=470, rock=('#8e95d2', '#737bc0'), snow='#ffffff', snowshade='#b3baee', shadow='#4d55a0', line=900, frac=0.5, so=0.3, haze='#e4e6ff'),
        dict(seed=3, n=4, base=1290, hmin=300, hmax=560, rock=('#666db2', '#4c5398'), snow='#ffffff', snowshade='#a4abe8', shadow='#2f3576', line=1060, frac=0.42, so=0.36),
        dict(seed=4, n=6, base=1440, hmin=90, hmax=220, rock=('#454c8f', '#363c7a'), shadow='#1f2458', so=0.3),
    ]

# Fjelltopper
build('fjell-natt', NIGHT_SKY, f'<rect width="{W}" height="{H}" fill="url(#sky)"/><rect width="{W}" height="{H}" fill="url(#glow)"/>{stars(3, 280, 760)}'
      '<circle cx="2010" cy="230" r="44" fill="#eef0ff"/><circle cx="2032" cy="216" r="42" fill="#121633"/>', fjell_layers(True), haze='#5a5ea6')
build('fjell-dag', DAY_SKY, f'<rect width="{W}" height="{H}" fill="url(#sky)"/><rect width="{W}" height="{H}" fill="url(#glow)"/>', fjell_layers(False), haze='#ffffff')

# Nordlys
r = random.Random(9); bands = ''
for i, (y, col, op, w) in enumerate([(360, '#34d399', 0.55, 170), (290, '#2dd4bf', 0.4, 120), (450, '#a78bfa', 0.3, 110)]):
    pts = []; x = -100
    while x <= W + 100:
        pts.append((x, y + 110 * math.sin(x / (420 + i * 90) + i * 1.3) + r.uniform(-14, 14))); x += 70
    dd = 'M' + ' L'.join(f'{a:.0f},{b:.0f}' for a, b in pts)
    bands += f'<path d="{dd}" stroke="{col}" stroke-width="{w}" fill="none" opacity="{op}" filter="url(#blur)" stroke-linecap="round"/>'
    bands += f'<path d="{dd}" stroke="{col}" stroke-width="6" fill="none" opacity="{op * 0.9}" filter="url(#blur2)"/>'
build('nordlys', '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#040714"/><stop offset="0.6" stop-color="#0c1a2c"/><stop offset="1" stop-color="#18374a"/></linearGradient>'
      '<filter id="blur" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="50"/></filter><filter id="blur2"><feGaussianBlur stdDeviation="6"/></filter>',
      f'<rect width="{W}" height="{H}" fill="url(#sky)"/>{stars(8, 320, 900)}{bands}',
      [dict(seed=21, n=5, base=1150, hmin=250, hmax=450, rock=('#20374b', '#132433'), snow='#d3e6f1', snowshade='#6f93ab', shadow='#081420', line=960, frac=0.5, so=0.35, haze='#18374a'),
       dict(seed=22, n=4, base=1360, hmin=280, hmax=520, rock=('#132331', '#0a141e'), snow='#eaf4fa', snowshade='#7ea2ba', shadow='#03080e', line=1120, frac=0.42, so=0.4),
       dict(seed=23, n=6, base=1440, hmin=80, hmax=200, rock=('#081019', '#04080e'), shadow='#000')], haze='#18374a')

# Fjord: fjell som slutter ved vannkanten, og et svakt speilbilde
def fjord(night):
    name = 'fjord-natt' if night else 'fjord-dag'
    hz = 960
    L = fjell_layers(night)[:3]
    L[0] = dict(L[0], base=hz - 40, bottom=hz, line=hz - 40 - 200)
    L[1] = dict(L[1], base=hz, bottom=hz, n=3, seed=31, line=hz - 300, frac=0.45)
    L[2] = dict(L[2], base=hz + 10, bottom=hz + 10, n=2, seed=33, hmin=380, hmax=600, line=hz + 10 - 380, frac=0.4)
    water = ('#1c2452', '#0a0e26') if night else ('#9cabe6', '#6c7cc4')
    sky = NIGHT_SKY if night else DAY_SKY
    defs_extra = f'<linearGradient id="wat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{water[0]}"/><stop offset="1" stop-color="{water[1]}"/></linearGradient>'
    # bygg fjellene for å kunne speile dem
    body = build(name, sky + defs_extra, f'<rect width="{W}" height="{H}" fill="url(#sky)"/><rect width="{W}" height="{H}" fill="url(#glow)"/>' + (stars(5, 200, 640) if night else ''), L)
    mountains_svg = ''.join(body[2:])
    rr = random.Random(77)
    ripples = ''.join(f'<rect x="{rr.uniform(-200, W):.0f}" y="{hz + 14 + i * 16}" width="{rr.uniform(160, 700):.0f}" height="2" fill="#ffffff" opacity="{0.06 + 0.06 * rr.random():.2f}"/>' for i, _ in enumerate(range(28)))
    svg = open(os.path.join(OUT, name + '.svg')).read()
    water_el = (f'<rect y="{hz}" width="{W}" height="{H - hz}" fill="url(#wat)"/>'
                f'<g transform="translate(0,{2 * hz}) scale(1,-1)" opacity="0.28">{mountains_svg}</g>'
                f'<rect y="{hz}" width="{W}" height="{H - hz}" fill="url(#wat)" opacity="0.45"/>{ripples}')
    svg = svg.replace('</svg>', water_el + '</svg>')
    open(os.path.join(OUT, name + '.svg'), 'w').write(svg)
fjord(True); fjord(False)
for f in sorted(os.listdir(OUT)): print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'kB')
