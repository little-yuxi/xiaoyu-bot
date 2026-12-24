#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outDir = path.resolve(ROOT, outIdx >= 0 ? args[outIdx + 1] : 'dist');
const baseFlag = args.indexOf('--base-url');
const baseUrl = (baseFlag >= 0 ? args[baseFlag + 1] : process.env.XIAOYU_BOT_RELEASE_BASE_URL || '').replace(/\/+$/, '');
const notesIdx = args.indexOf('--notes');
const notes = notesIdx >= 0 ? args[notesIdx + 1] : '';
const requiredAssets = [
  'plugins/official.catalog/assets',
  'plugins/official.guide/assets',
  'plugins/official.miyoushe/assets',
];
const missingAssets = requiredAssets.filter((dir) => !fs.existsSync(path.join(ROOT, dir)));
if (missingAssets.length) {
  console.error(`缺少官方素材目录：${missingAssets.join('、')}；请先运行 node scripts/fetch-assets.mjs 再打包发布。`);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });
const file = `xiaoyu-bot-${pkg.version}.tar.gz`;
const archive = path.join(outDir, file);
const excludes = [
  '.git', 'data', 'node_modules', 'dist', 'releases', 'current', 'previous',
  'config.json', '.env', '.env.local', '*.log', '.tmp', 'tmp', 'coverage', '.assets-installed.json',
];
const tarArgs = ['-czf', archive, '-C', path.dirname(ROOT), ...excludes.flatMap((x) => ['--exclude', `${path.basename(ROOT)}/${x}`]), path.basename(ROOT)];
execFileSync('tar', tarArgs);
const bytes = fs.readFileSync(archive);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const manifest = {
  version: pkg.version,
  url: baseUrl ? `${baseUrl}/${file}` : file,
  sha256,
  size: bytes.length,
  minVersion: '0.1.0',
  notes,
  channel: 'stable',
  publishedAt: new Date().toISOString(),
};
const manifestFile = path.join(outDir, 'update.json');
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ archive, manifest: manifestFile, ...manifest }, null, 2));
