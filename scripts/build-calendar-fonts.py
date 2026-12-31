#!/usr/bin/env python3
"""Build bitmap atlases for plugins/official.miyou/assets/calendar (development helper).

Requires Pillow, numpy and fontTools. The source font is ZCOOL KuaiLe
(SIL OFL 1.1); its license ships in plugins/official.miyou/assets/calendar.
"""
import json, sys, zlib
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / 'plugins' / 'official.miyou' / 'assets' / 'calendar'
FONT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'assets' / 'ZCOOLKuaiLe.ttf'

HEAD_TEXT = (
    '原神日历崩坏星穹铁道绝区零星布谷地小鱼陪你安排游戏日常进行中即将开始天内结束更新月日周'
    '一二三四五六今天开结·：剩还有开始常驻开放深渊挑战个玩法混沌回忆虚构叙事末日幻影异相仲裁王棋数据'
    'Created By发看剩余后个小段卡片'
)

def build(name, size, codepoints, cols=128):
    font_path = str(FONT)
    font = ImageFont.truetype(font_path, size)
    chars = ''.join(chr(cp) for cp in codepoints)
    rows = (len(chars) + cols - 1) // cols
    wpx, hpx = cols * size, rows * size
    im = Image.new('L', (wpx, hpx), 0)
    d = ImageDraw.Draw(im)
    for i, ch in enumerate(chars):
        d.text(((i % cols) * size, (i // cols) * size), ch, font=font, fill=255, anchor='lt')
    bits = (np.asarray(im, dtype=np.uint8) >= 96)
    packed = np.packbits(bits.ravel(), bitorder='little').tobytes()
    (PLUGIN / f'{name}.bin').write_bytes(zlib.compress(packed, 9))
    advances = [max(1, min(size, round(font.getlength(ch)))) for ch in chars]
    meta = {
        'size': size, 'cols': cols, 'widthPx': wpx, 'heightPx': hpx,
        'chars': chars, 'advances': advances,
    }
    (PLUGIN / f'{name}.json').write_text(json.dumps(meta, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(name, 'glyphs', len(chars), 'grid', wpx, 'x', hpx, 'bin', (PLUGIN / f'{name}.bin').stat().st_size, 'bytes')

def main():
    PLUGIN.mkdir(parents=True, exist_ok=True)
    cmap = TTFont(str(FONT)).getBestCmap()
    # All printable glyphs in the font: robust for future announcement titles.
    body_cps = sorted(cp for cp in cmap if chr(cp).isprintable() and not chr(cp).isspace() and chr(cp) != '\u3000')
    build('font-body', 30, body_cps, cols=128)
    head_set = set(ord(c) for c in HEAD_TEXT if ord(c) in cmap)
    head_set.update(range(32, 127))
    build('font-head', 56, sorted(head_set), cols=32)

if __name__ == '__main__':
    main()
