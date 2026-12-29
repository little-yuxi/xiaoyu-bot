import test from 'node:test';
import assert from 'node:assert/strict';
import { tarExtractArgs } from '../src/tar.mjs';

test('Windows 上用 UTF-8 hdrcharset 解压素材包，其他平台保持默认参数', () => {
  assert.deepEqual(tarExtractArgs('pack.tar.gz', 'out', 'win32'),
    ['--options', 'hdrcharset=UTF-8', '-xzf', 'pack.tar.gz', '-C', 'out']);
  assert.deepEqual(tarExtractArgs('pack.tar.gz', 'out', 'linux'),
    ['-xzf', 'pack.tar.gz', '-C', 'out']);
});
