#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-smoke-'));
const configPath = path.join(tmp, 'config.json');
fs.writeFileSync(configPath, JSON.stringify({
  server: { host: '127.0.0.1', port: 0 },
  access: { allowAll: false, allowPrivate: true, allowedUsers: ['demo'], allowedGroups: [] },
}));

const app = await createApp({ configPath, dataDir: path.join(tmp, 'data'), adminToken: 'smoke-token', logger });
const base = `http://127.0.0.1:${app.port}`;
try {
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
  assert.equal((await fetch(`${base}/api/state`)).status, 401);
  const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'smoke-token' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = async (url, opts = {}) => {
    const res = await fetch(base + url, { ...opts, headers: { 'Content-Type': 'application/json', cookie } });
    return { status: res.status, body: await res.json() };
  };
  const state = await call('/api/state');
  assert.equal(state.status, 200);
  assert.equal(state.body.plugins.length, 1);
  assert.equal(state.body.plugins[0].id, 'xiaoyubot.menu');
  assert.equal(state.body.plugins[0].source, 'builtin');
  assert.deepEqual(state.body.plugins.filter((p) => p.enabled).map((p) => p.id), ['xiaoyubot.menu']);
  assert.equal(state.body.assetPacks.packs.length, 5);
  const help = await call('/api/dev/mock-message', { method: 'POST', body: JSON.stringify({ text: '~help' }) });
  const helpReply = help.body.replies[0];
  if (helpReply.type === 'image') assert.ok(helpReply.bytes > 1000);
  else assert.match(helpReply.text, /小鱼机器人指令菜单/);
  const consoleRes = await fetch(`${base}/console/`);
  assert.equal(consoleRes.status, 200);
  console.log('smoke ok', { port: app.port, plugins: state.body.plugins.map((p) => p.id), stats: state.body.stats });
} finally {
  await app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
