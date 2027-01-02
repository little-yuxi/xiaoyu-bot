import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { OneBotAdapter, maskWsUrl, probeOneBot, normalizeOneBotMessage, normalizeOneBotNotice } from '../src/adapters/onebot.mjs';

const logger = { debug() {}, info() {}, warn() {}, error() {} };

async function startWsServer() {
  const seen = [];
  const sockets = new Set();
  const server = http.createServer((req, res) => { res.writeHead(404); res.end(); });
  server.on('upgrade', (req, socket) => {
    seen.push(req.url);
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    const key = String(req.headers['sec-websocket-key'] || '');
    const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '', '',
    ].join('\r\n'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    seen,
    async close() {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('maskWsUrl 隐藏地址里的密码和 token', () => {
  assert.equal(maskWsUrl('ws://127.0.0.1:3001'), 'ws://127.0.0.1:3001/');
  assert.equal(maskWsUrl('ws://127.0.0.1:3001?access_token=secret'), 'ws://127.0.0.1:3001/?access_token=***');
  assert.equal(maskWsUrl('ws://user:pass@127.0.0.1:3001/ws?token=t'), 'ws://***@127.0.0.1:3001/ws?token=***');
  assert.equal(maskWsUrl('not a url ?token=abc'), 'not a url ?token=***');
});

test('OneBot 消息补充提及、引用与时间戳，通知单独归一化', () => {
  const msg = normalizeOneBotMessage({
    post_type: 'message', message_type: 'group', group_id: 123, user_id: 456, message_id: 99,
    time: 1700000000, sender: { card: '群名片' },
    message: [
      { type: 'reply', data: { id: '88' } },
      { type: 'at', data: { qq: '1' } },
      { type: 'text', data: { text: ' ~help' } },
      { type: 'image', data: { file: 'x.png' } },
    ],
  });
  assert.equal(msg.replyTo, '88');
  assert.deepEqual(msg.mentions, ['1']);
  assert.equal(msg.timestamp, 1700000000000);
  assert.equal(msg.text, '@1 ~help[图片]');
  assert.equal(msg.nickname, '群名片');

  const notice = normalizeOneBotNotice({
    post_type: 'notice', notice_type: 'group_increase', sub_type: 'approve',
    group_id: 123, user_id: 456, operator_id: 789, time: 1700000001,
  });
  assert.equal(notice.kind, 'notice');
  assert.equal(notice.noticeType, 'group_increase');
  assert.equal(notice.groupId, '123');
  assert.equal(notice.userId, '456');
  assert.equal(notice.operatorId, '789');
  assert.equal(notice.time, 1700000001000);
  assert.equal(normalizeOneBotNotice({ post_type: 'message' }), null);
});

test('probeOneBot：握手成功、token 出现在请求里但响应会隐藏', async () => {
  const server = await startWsServer();
  try {
    const result = await probeOneBot({ wsUrl: `ws://127.0.0.1:${server.port}/onebot`, accessToken: 'probe-secret', timeoutMs: 3000 });
    assert.equal(result.ok, true);
    assert.ok(result.latencyMs >= 0);
    assert.match(server.seen[0], /^\/onebot\?access_token=probe-secret$/);
    assert.doesNotMatch(result.url, /probe-secret/);
    assert.match(result.url, /access_token=\*\*\*/);
  } finally { await server.close(); }
});

test('probeOneBot：格式不对、连不上或超时会返回具体错误', async () => {
  const bad = await probeOneBot({ wsUrl: 'http://127.0.0.1:3001' });
  assert.equal(bad.ok, false);
  const unreachable = await probeOneBot({ wsUrl: 'ws://127.0.0.1:1', timeoutMs: 1500 });
  assert.equal(unreachable.ok, false);
  assert.ok(unreachable.error);
});

test('OneBotAdapter：记录连接状态、错误与断线重连', async () => {
  const original = globalThis.WebSocket;
  class FakeWebSocket extends EventTarget {
    static instances = [];
    constructor(url) { super(); this.url = url; this.closed = false; FakeWebSocket.instances.push(this); }
    close() { this.closed = true; }
    open() { this.dispatchEvent(new Event('open')); }
    fail(message) { this.dispatchEvent(Object.assign(new Event('error'), { message })); }
    drop(code, reason = '') { this.dispatchEvent(Object.assign(new Event('close'), { code, reason })); }
    message(data) { this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(data) })); }
  }
  globalThis.WebSocket = FakeWebSocket;
  const received = [];
  const adapter = new OneBotAdapter({
    wsUrl: 'ws://127.0.0.1:3001/?secret=1',
    accessToken: 'ws-secret',
    logger,
    onMessage: (m) => received.push(m),
  });
  try {
    assert.equal(adapter.status().state, 'idle');
    await adapter.start();
    assert.equal(adapter.status().state, 'connecting');
    const ws = FakeWebSocket.instances.at(-1);
    assert.match(ws.url, /access_token=ws-secret/);

    ws.open();
    assert.equal(adapter.status().state, 'connected');
    assert.ok(adapter.status().connectedAt);
    ws.message({
      post_type: 'message', message_type: 'group', self_id: 1, user_id: 2, group_id: 3,
      message_id: 4, raw_message: 'hi', sender: { nickname: 'n' },
      message: [{ type: 'text', data: { text: 'hi' } }],
    });
    assert.equal(received.length, 1);
    assert.equal(received[0].text, 'hi');
    assert.ok(adapter.status().lastMessageAt);

    ws.fail('boom');
    assert.match(adapter.status().lastError, /boom/);
    ws.drop(1006, 'reset');
    assert.equal(adapter.status().state, 'reconnecting');
    assert.equal(adapter.status().reconnectAttempts, 1);
    assert.ok(adapter.status().lastDisconnectAt);

    await adapter.stop();
    assert.equal(adapter.status().state, 'stopped');
  } finally {
    await adapter.stop().catch(() => {});
    globalThis.WebSocket = original;
  }
});

test('OneBotAdapter：转发群通知，群管动作发到对应 OneBot 接口', async () => {
  const original = globalThis.WebSocket;
  class FakeWebSocket extends EventTarget {
    static instances = [];
    constructor(url) { super(); this.url = url; this.sent = []; this.readyState = 0; FakeWebSocket.instances.push(this); }
    close() {}
    open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
    send(text) { this.sent.push(JSON.parse(text)); }
    message(data) { this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(data) })); }
  }
  globalThis.WebSocket = FakeWebSocket;
  const notices = [];
  const messages = [];
  const adapter = new OneBotAdapter({
    wsUrl: 'ws://127.0.0.1:3001',
    logger,
    onMessage: (m) => messages.push(m),
    onEvent: (e) => notices.push(e),
  });
  try {
    await adapter.start();
    const ws = FakeWebSocket.instances.at(-1);
    ws.open();
    ws.message({
      post_type: 'notice', notice_type: 'group_increase', sub_type: 'invite',
      group_id: 100, user_id: 200, operator_id: 300, time: 1700000000,
    });
    assert.equal(notices.length, 1);
    assert.equal(notices[0].noticeType, 'group_increase');
    assert.equal(messages.length, 0);

    const reply = (p, data = {}) => {
      const call = ws.sent.at(-1);
      ws.message({ status: 'ok', retcode: 0, echo: call.echo, data });
      return p;
    };
    let pending = adapter.deleteMessage('100', '7001');
    assert.equal(ws.sent.at(-1).action, 'delete_msg');
    assert.deepEqual(ws.sent.at(-1).params, { message_id: 7001 });
    await reply(pending);

    pending = adapter.banGroupMember('100', '200', 600);
    assert.equal(ws.sent.at(-1).action, 'set_group_ban');
    assert.deepEqual(ws.sent.at(-1).params, { group_id: 100, user_id: 200, duration: 600 });
    await reply(pending);

    pending = adapter.kickGroupMember('100', '200', { rejectAddRequest: true });
    assert.equal(ws.sent.at(-1).action, 'set_group_kick');
    assert.deepEqual(ws.sent.at(-1).params, { group_id: 100, user_id: 200, reject_add_request: true });
    await reply(pending);

    pending = adapter.getGroupMemberInfo('100', '200', { noCache: true });
    assert.equal(ws.sent.at(-1).action, 'get_group_member_info');
    assert.deepEqual(ws.sent.at(-1).params, { group_id: 100, user_id: 200, no_cache: true });
    await reply(pending, { user_id: 200, nickname: '小鱼', card: '鱼鱼', role: 'admin' });
    const info = await pending;
    assert.equal(info.role, 'admin');
    assert.equal(info.nickname, '小鱼');
    assert.equal(info.card, '鱼鱼');
  } finally {
    await adapter.stop().catch(() => {});
    globalThis.WebSocket = original;
  }
});
