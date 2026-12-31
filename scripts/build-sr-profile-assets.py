#!/usr/bin/env python3
"""Rebuild the Honkai: Star Rail character-panel assets from the maintainer's miao-plugin copy.

Usage: python3 scripts/build-sr-profile-assets.py [--src /path/to/miao-plugin/resources/meta-sr]

Generated files live under plugins/official.miyou/{lib,assets}/miyoushe/ and are committed.
Metadata / score rules come from MIT-licensed miao-plugin; splash and face art
remain game artwork covered by the maintainer's asset authorization.
"""
import argparse
import glob
import json
import os
import shutil
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / 'plugins' / 'official.miyou'
LIB = PLUGIN / 'lib' / 'miyoushe'
ASSETS = PLUGIN / 'assets' / 'miyoushe'
FEET_Y = {'银狼LV.999': 0.67, '星神★阿哈': 0.66, '昔涟': 0.80}
FEET_MARGIN = {'星神★阿哈': 0.10}
CASCADE = Path(os.environ.get('XIAOYU_ANIMEFACE_CASCADE') or ROOT / 'scripts' / 'lbpcascade_animeface.xml')

try:
    import cv2
except Exception:
    cv2 = None


def write_webp(src, dst, max_width, quality):
    im = Image.open(src).convert('RGBA' if src.suffix.lower() == '.webp' else 'RGB')
    if im.width > max_width:
        h = round(im.height * max_width / im.width)
        im = im.resize((max_width, h), Image.LANCZOS)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, 'WEBP', quality=quality, method=4)


def face_center(path):
    if cv2 is None or not path.exists():
        return 0.5, None
    try:
        casc = cv2.CascadeClassifier(str(CASCADE))
        if casc.empty():
            return 0.5, None
        im = cv2.imread(str(path), cv2.IMREAD_COLOR)
        if im is None:
            return 0.5, None
        h, w = im.shape[:2]
        scale = 1000 / max(h, w)
        small = cv2.resize(im, (int(w * scale), int(h * scale)))
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        faces = casc.detectMultiScale(gray, scaleFactor=1.05, minNeighbors=3, minSize=(30, 30))
        if len(faces) == 0:
            return 0.5, None
        x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
        fx = (x + fw / 2) / small.shape[1]
        fy = (y + fh / 2) / small.shape[0]
        if not (0.08 <= fx <= 0.92 and 0.08 <= fy <= 0.72):
            return 0.5, None
        return float(fx), float(fy)
    except Exception:
        return 0.5, None


def art_positions(path, cname):
    try:
        w, h = Image.open(path).size
    except Exception:
        return 0.0, 80.0
    visible = (356.0 / (600.0 * h / w))
    if visible >= 1:
        return 0.0, 0.0
    fx, fy = face_center(path)
    art_shift = round((0.5 - fx) * 600, 1)
    feet = FEET_Y.get(cname)
    if feet is None:
        feet = min(0.96, fy + 0.29) if fy is not None else 0.90
    start = feet + FEET_MARGIN.get(cname, 0.015) - visible
    start = max(0.0, min(1.0 - visible, start))
    return art_shift, round(start / (1.0 - visible) * 100, 2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(ROOT / 'assets' / 'miao-plugin' / 'resources' / 'meta-sr'))
    ap.add_argument('--aliases', default=str(ROOT / 'state' / 'xiaoyu-char-aliases.json'))
    ap.add_argument('--gs-chars', default='')
    args = ap.parse_args()
    src = Path(args.src)
    char_root = src / 'character'

    # 1. score rules (MIT, miao-plugin)
    rules = LIB / 'miao-sr'
    if rules.exists():
        shutil.rmtree(rules)
    (rules / 'artifact').mkdir(parents=True, exist_ok=True)
    shutil.copy2(src / 'artifact' / 'artis-mark.js', rules / 'artifact' / 'artis-mark.mjs')

    # 2. character metadata + precomputed art positions
    metas = {}
    for p in sorted(char_root.glob('*/data.json')):
        d = json.loads(p.read_text(encoding='utf-8'))
        name = d.get('name') or p.parent.name
        splash = p.parent / 'imgs' / 'splash.webp'
        art_shift, art_pos_y = art_positions(splash, name)
        metas[name] = {
            'weapon': d.get('weapon') or '',
            'baseAttr': d.get('baseAttr') or {},
            'artShift': art_shift,
            'artPosY': art_pos_y,
        }
    (LIB / 'sr-profile-meta.mjs').write_text(
        '// Generated from miao-plugin meta-sr character data.json (MIT).\n'
        'export const SR_PROFILE_META = ' + json.dumps(metas, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8')

    # 3. weapon skill metadata
    weapons = {}
    for p in sorted((src / 'weapon').glob('*/*/data.json')):
        d = json.loads(p.read_text(encoding='utf-8'))
        skill = d.get('skill') or {}
        weapons[f"{p.parent.parent.name}|{p.parent.name}"] = {
            'skill': {
                'name': skill.get('name') or '',
                'desc': skill.get('desc') or '',
                'tables': skill.get('tables') or {},
            },
        }
    (LIB / 'sr-weapon-meta.mjs').write_text(
        '// Generated from miao-plugin meta-sr weapon data.json (MIT).\n'
        'export const SR_WEAPON_META = ' + json.dumps(weapons, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8')

    # 4. relic set metadata (set effects and piece -> set)
    arti = json.loads((src / 'artifact' / 'data.json').read_text(encoding='utf-8'))
    sets = {}
    piece_set = {}
    for s in arti.values():
        sn = s.get('name') or ''
        if not sn:
            continue
        sets[sn] = s.get('skills') or {}
        for piece in (s.get('idxs') or {}).values():
            if piece.get('name'):
                piece_set[piece['name']] = sn
    (LIB / 'sr-artifact-meta.mjs').write_text(
        '// Generated from miao-plugin meta-sr artifact/data.json (MIT).\n'
        'export const SR_ARTIFACT_SETS = ' + json.dumps(sets, ensure_ascii=False, separators=(',', ':')) + '\n'
        'export const SR_ARTIFACT_PIECE_SET = ' + json.dumps(piece_set, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8')

    # 5. aliases: add canonical names for all three games (keeps existing state aliases)
    alias_path = Path(args.aliases)
    raw = json.loads(alias_path.read_text(encoding='utf-8')).get('aliases', {})
    out_aliases = {'gs': {}, 'sr': {}, 'zzz': {}}
    for k, v in raw.items():
        if not isinstance(v, dict) or not v.get('name'):
            continue
        g = v.get('game') or 'gs'
        if g in out_aliases:
            out_aliases[g][str(k).lower()] = v['name']
    gs_chars = Path(args.gs_chars) if args.gs_chars else src.parent / 'meta-gs' / 'character'
    for p in gs_chars.glob('*/data.json'):
        n = p.parent.name
        out_aliases['gs'].setdefault(n.lower(), n)
    for n in metas:
        # 同名角色若已在其他游戏别名表中（如绝区零的艾莲/耀嘉音），
        # 不覆盖裸名；用“崩铁/星铁+角色名”可精确调用崩铁面板。
        if n.lower() in out_aliases['gs'] or n.lower() in out_aliases['zzz']:
            continue
        out_aliases['sr'].setdefault(n.lower(), n)
    # ZZZ canonical names are already in state aliases; keep no extra guesses here.
    (LIB / 'character-aliases.mjs').write_text(
        '// Generated from state/xiaoyu-char-aliases.json + canonical character names.\n'
        'export const CHARACTER_ALIASES = ' + json.dumps(out_aliases, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8')

    # 6. splash / face artwork
    splash_dst = ASSETS / 'hsr-profile' / 'splash'
    face_dst = ASSETS / 'hsr-profile' / 'face'
    for d in (splash_dst, face_dst):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True)
    splash_n = face_n = 0
    for p in sorted(char_root.glob('*/imgs/splash.webp')):
        write_webp(p, splash_dst / (p.parent.parent.name + '.webp'), 1200, 60)
        splash_n += 1
    for p in sorted(char_root.glob('*/imgs/face.webp')):
        write_webp(p, face_dst / (p.parent.parent.name + '.webp'), 256, 78)
        face_n += 1

    # 7. element icons
    elem_dst = ASSETS / 'hsr-profile' / 'element'
    elem_dst.mkdir(parents=True, exist_ok=True)
    icon_src = src / 'public' / 'icons'
    for p in sorted(icon_src.glob('*.webp')):
        if p.name.startswith('elem') or p.name.startswith('elm'):
            shutil.copy2(p, elem_dst / p.name)

    # 8. template: reuse the GS template structure with HSR overrides
    tpl = (ASSETS / 'templates' / 'gs-profile.html').read_text(encoding='utf-8')
    tpl = tpl.replace('<div class="frame">__CONTENT__</div>', '<div class="frame hsr">__CONTENT__</div>')
    extra = '''<style>
.frame.hsr .hero-blur{position:absolute;inset:0;background-size:cover;background-position:center 80%;background-repeat:no-repeat;filter:blur(22px) brightness(.72);transform:scale(1.12)}
.frame.hsr .hero-bg{background-position:center 80%;background-size:cover;background-repeat:no-repeat}
.frame.hsr .talent{width:40px;height:40px}
.frame.hsr .talents{gap:6px}
.frame.hsr .talent b{min-width:18px;height:18px;line-height:14px;font-size:10px;border-radius:9px;padding:0 3px}
.frame.hsr .cons-item{width:28px;height:28px}
.frame.hsr .cons{gap:4px}
.frame.hsr .hsr-set{height:auto;margin-top:8px}
.frame.theme-ice{--accent:#4ba6d8}
.frame.theme-fire{--accent:#e06345}
.frame.theme-wind{--accent:#27b3a2}
.frame.theme-lightning{--accent:#8b64e0}
.frame.theme-physical{--accent:#9aa3b2}
.frame.theme-quantum{--accent:#5f58d8}
.frame.theme-imaginary{--accent:#d3ad4d}
</style>'''
    tpl = tpl.replace('</head>', extra + '</head>')
    (ASSETS / 'templates' / 'hsr-profile.html').write_text(tpl, encoding='utf-8')

    print(json.dumps({
        'characters': len(metas),
        'weapons': len(weapons),
        'relicSets': len(sets),
        'relicPieces': len(piece_set),
        'aliases': {k: len(v) for k, v in out_aliases.items()},
        'splash': splash_n,
        'face': face_n,
        'splashBytes': sum(p.stat().st_size for p in splash_dst.glob('*.webp')),
        'faceBytes': sum(p.stat().st_size for p in face_dst.glob('*.webp')),
    }, ensure_ascii=False))


if __name__ == '__main__':
    main()
