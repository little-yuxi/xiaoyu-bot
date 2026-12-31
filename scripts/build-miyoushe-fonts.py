#!/usr/bin/env python3
"""Build bitmap atlas for plugins/official.miyou/assets/miyoushe (development helper).

Primary font: ZCOOL KuaiLe (SIL OFL 1.1).
Fallback for CJK Unified Ideographs missing from ZCOOL KuaiLe: Droid Sans
Fallback (Apache License 2.0), so dynamic game names/locations do not turn
into '?'.
"""
import json, sys, zlib
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / 'plugins' / 'official.miyou' / 'assets' / 'miyoushe'
PRIMARY = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'assets' / 'ZCOOLKuaiLe.ttf'
FALLBACK = Path(sys.argv[2]) if len(sys.argv) > 2 else Path('/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf')

def build(name, size, codepoints, primary_cmap, cols=128):
    pfont = ImageFont.truetype(str(PRIMARY), size)
    ffont = ImageFont.truetype(str(FALLBACK), size)
    chars = ''.join(chr(cp) for cp in codepoints)
    rows = (len(chars) + cols - 1) // cols
    wpx, hpx = cols * size, rows * size
    im = Image.new('L', (wpx, hpx), 0)
    d = ImageDraw.Draw(im)
    advances = []
    for i, ch in enumerate(chars):
        font = pfont if ord(ch) in primary_cmap else ffont
        x, y = (i % cols) * size, (i // cols) * size
        d.text((x, y), ch, font=font, fill=255, anchor='lt')
        advances.append(max(1, min(size, round(font.getlength(ch)))))
    bits = (np.asarray(im, dtype=np.uint8) >= 96)
    packed = np.packbits(bits.ravel(), bitorder='little').tobytes()
    (PLUGIN / f'{name}.bin').write_bytes(zlib.compress(packed, 9))
    meta = {
        'size': size, 'cols': cols, 'widthPx': wpx, 'heightPx': hpx,
        'chars': chars, 'advances': advances,
    }
    (PLUGIN / f'{name}.json').write_text(json.dumps(meta, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(name, 'glyphs', len(chars), 'grid', wpx, 'x', hpx, 'bin', (PLUGIN / f'{name}.bin').stat().st_size, 'bytes')

def main():
    PLUGIN.mkdir(parents=True, exist_ok=True)
    pcmap = TTFont(str(PRIMARY)).getBestCmap()
    fcmap = TTFont(str(FALLBACK)).getBestCmap()
    body = ([0x20] if 0x20 in pcmap else []) + sorted(cp for cp in pcmap if cp != 0x20 and chr(cp).isprintable() and not chr(cp).isspace() and chr(cp) != '\u3000')
    have = set(body)
    fallback_cjk = sorted(
        cp for cp in fcmap
        if (0x3400 <= cp <= 0x4DBF or 0x4E00 <= cp <= 0x9FFF)
        and cp not in have
        and chr(cp).isprintable()
    )
    build('font-body', 30, body + fallback_cjk, pcmap, cols=128)

if __name__ == '__main__':
    main()
