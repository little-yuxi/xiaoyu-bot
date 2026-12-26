import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { apply } from '../src/dsh-plugin.mjs';

function fakeContext() {
  const handlers = new Map();
  return {
    on(event, handler) {
      handlers.set(event, handler);
    },
    dispose() {
      handlers.get('dispose')?.();
    },
  };
}

test('DSH plugin applies autoStart=false without starting a child process', () => {
  const ctx = fakeContext();
  assert.doesNotThrow(() => apply(ctx, { autoStart: false, port: 1 }));
  assert.equal(typeof ctx.dispose, 'function');
  ctx.dispose();
});

test('DSH plugin refuses an invalid port without throwing', () => {
  const ctx = fakeContext();
  assert.doesNotThrow(() => apply(ctx, { port: 0 }));
  ctx.dispose();
});

test('DSH plugin uses XIAOYU_BOT_DIR to locate src/cli.mjs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dir-env-'));
  const saved = {
    XIAOYU_BOT_DIR: process.env.XIAOYU_BOT_DIR,
    MIYOUCABIN_DIR: process.env.MIYOUCABIN_DIR,
    YUCABIN_DIR: process.env.YUCABIN_DIR,
  };
  const warnings = [];
  const originalWarn = console.warn;
  process.env.XIAOYU_BOT_DIR = dir;
  delete process.env.MIYOUCABIN_DIR;
  delete process.env.YUCABIN_DIR;
  console.warn = (message) => warnings.push(String(message));
  try {
    const ctx = fakeContext();
    apply(ctx, {});
    assert.ok(
      warnings.some((line) => line.includes('source was not found') && line.includes(dir)),
      `expected a missing-source warning for ${dir}, got: ${warnings.join(' | ')}`,
    );
    ctx.dispose();
  } finally {
    console.warn = originalWarn;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DSH plugin prefers xiaoyuBotDir over XIAOYU_BOT_DIR', () => {
  const envDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dir-env-'));
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoyu-bot-dir-config-'));
  const saved = process.env.XIAOYU_BOT_DIR;
  const warnings = [];
  const originalWarn = console.warn;
  process.env.XIAOYU_BOT_DIR = envDir;
  console.warn = (message) => warnings.push(String(message));
  try {
    const ctx = fakeContext();
    apply(ctx, { xiaoyuBotDir: configDir });
    assert.ok(
      warnings.some((line) => line.includes('source was not found') && line.includes(configDir)),
      `expected a missing-source warning for ${configDir}, got: ${warnings.join(' | ')}`,
    );
    assert.ok(!warnings.some((line) => line.includes(envDir)), 'environment directory should not win over xiaoyuBotDir');
    ctx.dispose();
  } finally {
    console.warn = originalWarn;
    if (saved === undefined) delete process.env.XIAOYU_BOT_DIR;
    else process.env.XIAOYU_BOT_DIR = saved;
    fs.rmSync(envDir, { recursive: true, force: true });
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

test('DSH plugin starts XiaoyuBot and stops it again on dispose', { timeout: 30000 }, async () => {
  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port: picked } = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(picked)));
    });
  });
  const ctx = fakeContext();
  apply(ctx, { port, waitMs: 15000 });

  let healthy = false;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (response.ok) {
        healthy = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal(healthy, true, 'XiaoyuBot should answer /healthz');
  ctx.dispose();
  await new Promise((resolve) => setTimeout(resolve, 300));

  let stopped = false;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(500) });
    stopped = !response.ok;
  } catch {
    stopped = true;
  }
  assert.equal(stopped, true, 'XiaoyuBot should stop after plugin dispose');
});
