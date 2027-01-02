#!/usr/bin/env python3
"""Draws Wend's demo (assets/screens/wend-demo.webp, and wend-demo-still.webp for reduced motion). No windows: uses a headless browser.
Run: python3 design/wend-demo/make.py <chrome-headless-shell>. Needs img2webp and cwebp (brew install webp)."""
import pathlib, subprocess, sys, tempfile, urllib.parse
from concurrent.futures import ThreadPoolExecutor
here = pathlib.Path(__file__).resolve().parent
out = here.parents[1] / 'assets' / 'screens'
def story(wrong, right, rtl_wrong, rtl_right):
    f = [(wrong[:i], 'type', rtl_wrong, 170) for i in range(1, len(wrong))]
    return f + [(wrong, 'type', rtl_wrong, 1100), (wrong, 'sel', rtl_wrong, 1000), (wrong, 'k1', rtl_wrong, 260),
                (wrong, 'k0', rtl_wrong, 160), (wrong, 'k2', rtl_wrong, 300), (right, 'ok', rtl_right, 2200)]
frames = story('akuo', 'שלום', 'l', 'r') + story('יקךךם', 'hello', 'r', 'l')
with tempfile.TemporaryDirectory() as tmp:
    def shot(i):
        t, mode, side, _ = frames[i]
        png = f'{tmp}/{i:02}.png'
        subprocess.run([sys.argv[1], '--headless', '--hide-scrollbars', '--force-device-scale-factor=1.5', '--window-size=800,300', f'--user-data-dir={tmp}/p{i}',
                        f'--screenshot={png}', (here / 'demo.html').as_uri() + '#' + urllib.parse.quote(f'{t}|{mode}|{side}')], check=True, capture_output=True, timeout=40)
        return png
    with ThreadPoolExecutor(4) as pool: pngs = list(pool.map(shot, range(len(frames))))
    args = ['img2webp', '-loop', '0', '-lossless']
    for png, f in zip(pngs, frames): args += ['-d', str(f[3]), png]
    subprocess.run(args + ['-o', str(out / 'wend-demo.webp')], check=True, capture_output=True)
    last = next(i for i, f in enumerate(frames) if f[1] == 'ok')
    subprocess.run(['cwebp', '-quiet', '-lossless', pngs[last], '-o', str(out / 'wend-demo-still.webp')], check=True)
    if len(sys.argv) > 2: subprocess.run(['cp', *pngs, sys.argv[2]], check=True)
