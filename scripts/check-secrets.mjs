#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules', 'data', 'dist', 'releases', 'current', 'previous', 'coverage']);
const PATTERNS = [
  [/ghp_[A-Za-z0-9]{30,}/, 'GitHub personal token'],
  [/github_pat_[A-Za-z0-9_]{20,}/, 'GitHub fine-grained token'],
  [/sk-[A-Za-z0-9]{20,}/, 'OpenAI-style API key'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/^\s*(?:\$?env:)?MIYOUCABIN_ADMIN_TOKEN\s*[:=]\s*(?!(?:["']?change-me|["']?\$\{|["']?$))[^\s#]+/, '硬编码管理员令牌'],
];
const hits = [];
let files = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    if (!entry.isFile() || /\.(png|jpe?g|webp|gif|svg|ico|woff2?|tar|tgz|gz)$/i.test(entry.name)) continue;
    files += 1;
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/\.example|README|模板|示例/.test(entry.name + line) && /change-me|示例|替换/.test(line)) return;
      for (const [re, label] of PATTERNS) {
        if (re.test(line)) hits.push(`${path.relative(ROOT, full)}:${i + 1} (${label})`);
      }
    });
  }
}
walk(ROOT);
if (hits.length) {
  console.error('发现疑似密钥或硬编码令牌：');
  for (const h of hits) console.error('  ' + h);
  process.exit(1);
}
console.log(`secret scan 通过：${files} 个文件，没有发现疑似密钥。`);
