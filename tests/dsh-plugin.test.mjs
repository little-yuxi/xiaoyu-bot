import assert from 'node:assert/strict';
import net from 'node:net';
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

test('DSH plugin starts MiyouCabin and stops it again on dispose', { timeout: 30000 }, async () => {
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
  assert.equal(healthy, true, 'MiyouCabin should answer /healthz');
  ctx.dispose();
  await new Promise((resolve) => setTimeout(resolve, 300));

  let stopped = false;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(500) });
    stopped = !response.ok;
  } catch {
    stopped = true;
  }
  assert.equal(stopped, true, 'MiyouCabin should stop after plugin dispose');
});
