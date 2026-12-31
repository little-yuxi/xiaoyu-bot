import fs from 'node:fs';
import path from 'node:path';

export function safeId(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '_') || 'plugin';
}

export function resolveWithin(base, name) {
  const resolved = path.resolve(base, String(name));
  const b = path.resolve(base);
  if (resolved !== b && !resolved.startsWith(b + path.sep)) throw new Error('路径越界');
  return resolved;
}

export function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
}

export function readJsonFile(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
