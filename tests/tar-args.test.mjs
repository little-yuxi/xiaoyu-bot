import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tarExtractArgs } from '../src/tar.mjs';
import { extractTarGz } from '../src/tar.mjs';

test('Windows 上用 UTF-8 hdrcharset 解压素材包，其他平台保持默认参数', () => {
  assert.deepEqual(tarExtractArgs('pack.tar.gz', 'out', 'win32'),
    ['--options', 'hdrcharset=UTF-8', '-xzf', 'pack.tar.gz', '-C', 'out']);
  assert.deepEqual(tarExtractArgs('pack.tar.gz', 'out', 'linux'),
    ['-xzf', 'pack.tar.gz', '-C', 'out']);
});

test('纯 JS 解压能还原「•」等 GBK 无法表示的文件名', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'yc-tar-'));
  try {
    const src = path.join(work, 'src');
    fs.mkdirSync(path.join(src, 'sr'), { recursive: true });
    fs.writeFileSync(path.join(src, 'sr', '千冶•刃.webp'), 'x');
    const archive = path.join(work, 'pack.tar.gz');
    execFileSync('tar', ['-czf', archive, '-C', src, '.']);
    const dest = path.join(work, 'out');
    await extractTarGz(archive, dest);
    assert.equal(fs.readFileSync(path.join(dest, 'sr', '千冶•刃.webp'), 'utf8'), 'x');
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
