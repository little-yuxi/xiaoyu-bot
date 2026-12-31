#!/usr/bin/env python3
"""Rebuild the Genshin character-panel assets from the maintainer's miao-plugin copy.

Usage: python3 scripts/build-gs-profile-assets.py [--src /path/to/miao-plugin/meta-gs]

The generated files live under plugins/official.miyou/{lib,assets}/miyoushe/ and are committed.
Rules / metadata / icons are MIT-licensed miao-plugin resources; splash and
face art remain game artwork covered by the maintainer's asset authorization.
"""
import argparse
import glob
import json
import os
import re
import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / 'plugins' / 'official.miyou'
LIB = PLUGIN / 'lib' / 'miyoushe'
ASSETS = PLUGIN / 'assets' / 'miyoushe'


def write_webp(src, dst, max_width, quality):
    im = Image.open(src).convert('RGBA' if src.suffix.lower() == '.webp' else 'RGB')
    if im.width > max_width:
        h = round(im.height * max_width / im.width)
        im = im.resize((max_width, h), Image.LANCZOS)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, 'WEBP', quality=quality, method=4)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(ROOT / 'assets' / 'miao-plugin' / 'resources' / 'meta-gs'))
    ap.add_argument('--aliases', default=str(ROOT / 'state' / 'xiaoyu-char-aliases.json'))
    ap.add_argument('--element-dir', default=str(ROOT / 'assets' / 'genshin' / 'resources' / 'img' / 'element'))
    ap.add_argument('--template', default=str(ROOT / 'scripts' / 'xiaoyu-profile-card.html'))
    args = ap.parse_args()
    src = Path(args.src)
    char_root = src / 'character'

    # 1. character score rules (MIT, miao-plugin)
    rules = LIB / 'miao-gs'
    if rules.exists():
        shutil.rmtree(rules)
    shutil.copy2(src / 'artifact' / 'artis-mark.js', (rules / 'artifact').mkdir(parents=True, exist_ok=True) or rules / 'artifact' / 'artis-mark.js')
    artis_count = 0
    for p in char_root.glob('*/artis.js'):
        dst = rules / 'character' / p.parent.name / 'artis.js'
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, dst)
        artis_count += 1

    # 2. compact metadata modules
    metas = {}
    for p in sorted(char_root.glob('*/data.json')):
        d = json.loads(p.read_text(encoding='utf-8'))
        metas[p.parent.name] = {
            'abbr': d.get('abbr') or p.parent.name,
            'baseAttr': d.get('baseAttr') or {},
        }
    (LIB / 'gs-character-meta.mjs').write_text(
        '// Generated from miao-plugin meta-gs character data.json (MIT).\n'
        'export const GS_CHARACTER_META = ' + json.dumps(metas, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8')

    weapons = {}
    for p in sorted((src / 'weapon').glob('*/*/data.json')):
        d = json.loads(p.read_text(encoding='utf-8'))
        aff = d.get('affixData') or {}
        weapons[f"{p.parent.parent.name}|{p.parent.name}"] = {
            'title': d.get('affixTitle') or '',
            'text': aff.get('text') or '',
            'datas': aff.get('datas') or {},
        }
    (LIB / 'gs-weapon-passive.mjs').write_text(
        '// Generated from miao-plugin meta-gs weapon data.json (MIT).\n'
        'export const GS_WEAPON_PASSIVE = ' + json.dumps(weapons, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8')

    # 3. aliases for all three games (only gs is consumed for now)
    alias_path = Path(args.aliases)
    raw = json.loads(alias_path.read_text(encoding='utf-8')).get('aliases', {})
    out_aliases = {'gs': {}, 'sr': {}, 'zzz': {}}
    for k, v in raw.items():
        if not isinstance(v, dict) or not v.get('name'):
            continue
        g = v.get('game') or 'gs'
        if g in out_aliases:
            out_aliases[g][str(k).lower()] = v['name']
    for p in char_root.glob('*/data.json'):
        n = p.parent.name
        out_aliases['gs'].setdefault(n.lower(), n)
    (LIB / 'character-aliases.mjs').write_text(
        '// Generated from state/xiaoyu-char-aliases.json + canonical character names.\n'
        'export const CHARACTER_ALIASES = ' + json.dumps(out_aliases, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8')

    # 4. splash / face artwork
    splash_dst = ASSETS / 'gs-profile' / 'splash'
    face_dst = ASSETS / 'gs-profile' / 'face'
    for d in (splash_dst, face_dst):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True)
    splash_n = face_n = 0
    for p in sorted(char_root.glob('*/imgs/splash.webp')):
        write_webp(p, splash_dst / (p.parent.parent.name + '.webp'), 1200, 65)
        splash_n += 1
    for p in sorted(char_root.glob('*/imgs/face.webp')):
        write_webp(p, face_dst / (p.parent.parent.name + '.webp'), 256, 78)
        face_n += 1

    # 5. element icons and template
    elem_dst = ASSETS / 'gs-profile' / 'element'
    elem_dst.mkdir(parents=True, exist_ok=True)
    elem_src = Path(args.element_dir)
    for p in sorted(elem_src.glob('*.png')):
        shutil.copy2(p, elem_dst / p.name)

    tpl = Path(args.template).read_text(encoding='utf-8')
    tpl = re.sub(r"""url\((['"])file://[^'"]*ZCOOLKuaiLe\.ttf\1\)""", "url('__FONT__')", tpl)
    (ASSETS / 'templates' / 'gs-profile.html').write_text(tpl, encoding='utf-8')

    print(json.dumps({
        'artis': artis_count,
        'characters': len(metas),
        'weapons': len(weapons),
        'aliases': {k: len(v) for k, v in out_aliases.items()},
        'splash': splash_n,
        'face': face_n,
        'splashBytes': sum(p.stat().st_size for p in splash_dst.glob('*.webp')),
        'faceBytes': sum(p.stat().st_size for p in face_dst.glob('*.webp')),
    }, ensure_ascii=False))


if __name__ == '__main__':
    main()
