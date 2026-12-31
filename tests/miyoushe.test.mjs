import test from 'node:test';
import assert from 'node:assert/strict';
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs';
import { makeAuthCookie, normCookie } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs';
import { renderQrPng } from '../plugins/official.miyou/lib/miyoushe/qr.mjs';

function jsonResponse(data) {
  return { ok: true, json: async () => data };
}

function pngSize(buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function createCtx(fetchImpl, config = {}) {
  const commands = new Map();
  const events = new Map();
  const replies = [];
  const images = [];
  const store = new Map();
  const ctx = {
    config: { pollIntervalMs: 1, pollMax: 2, qrTtlMs: 5000, qrPixelSize: 240, ...config },
    command(name, def) { commands.set(name, { name, ...def }); },
    on(event, handler) {
      const list = events.get(event) || [];
      list.push(handler);
      events.set(event, list);
    },
    async reply(message, text) { replies.push({ message, text: String(text) }); },
    async sendImage(message, image) { images.push({ message, image }); },
    storage: {
      async get(k) { return store.get(k); },
      async set(k, v) { store.set(k, v); },
      async delete(k) { store.delete(k); },
      async keys() { return [...store.keys()]; },
    },
    fetch: fetchImpl,
    logger: { warn() {}, error() {}, info() {}, debug() {} },
  };
  return { ctx, commands, events, replies, images, store };
}

const PRIVATE = { userId: '30001', chatId: '30001', groupId: null };
const GROUP = { userId: '30001', chatId: 'g-1', groupId: 'g-1' };

function qrFetch({ nickname = '小测试', uid = '10001', roleCount = 1, groupId } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u.includes('/account/ma-cn-passport/app/createQRLogin')) {
      return jsonResponse({ retcode: 0, message: 'OK', data: { url: 'https://user.mihoyou.com/qr?ticket=ticket-1', ticket: 'ticket-1' } });
    }
    if (u.includes('/account/ma-cn-passport/app/queryQRLoginStatus')) {
      return jsonResponse({
        retcode: 0,
        message: 'OK',
        data: {
          status: 'confirmed',
          tokens: [{ token: 'stoken-v2', name: 'stoken_v2', token_type: 1 }],
          user_info: { aid: '9001', mid: '8001' },
        },
      });
    }
    if (u.includes('/account/ma-cn-session/app/exchange')) {
      const body = JSON.parse(init.body);
      return jsonResponse({ retcode: 0, message: 'OK', data: { token: { token: body.dst_token_type === 2 ? 'ltoken-v' : 'cookie-v' } } });
    }
    if (u.includes('/binding/api/getUserGameRolesByCookie')) {
      return jsonResponse({
        retcode: 0,
        message: 'OK',
        data: { list: Array.from({ length: roleCount }, (_, i) => ({ game_biz: 'hk4e_cn', game_uid: String(Number(uid) + i), nickname: i === 0 ? nickname : `小号${i}`, region: 'cn_gf01', is_chosen: i === 0 })) },
      });
    }
    throw new Error(`unexpected fetch: ${u}`);
  };
  return { fetchImpl, calls };
}

test('official.miyoushe 注册全部指令并生成方形二维码 PNG', async () => {
  const state = createCtx(async () => { throw new Error('should not fetch'); });
  await plugin.setup(state.ctx);
  assert.deepEqual([...state.commands.keys()], ['扫码绑定', '解除绑定', '签到', '自动签到', '体力提醒', '体力', '原神名片', '原神', '原神深渊', '原神剧诗', '原神幽境', '崩铁混沌', '崩铁虚构', '崩铁末日', '崩铁异相', '原神抽卡记录', '崩铁抽卡记录', '星铁抽卡记录', '绝区零抽卡记录', '杏鲍菇名片', '星布谷地名片', '崩铁名片', '星铁名片', '绳匠', '绝区零深渊', '绝区零危局', '绝区零拟境', '绝区零爬塔', '绝区零临界推演', '绝区零启幕编演', '绝区零枯萎苗圃', '绝区零迷失之地', '绝区零迷宫诡域']);

  const png = renderQrPng('https://user.mihoyou.com/qr?ticket=ticket-1', { size: 240 });
  const { width, height } = pngSize(png.buffer);
  assert.equal(width, height);
  assert.ok(width >= 160 && width <= 360);
  assert.ok(png.buffer.length > 500);
  await plugin.dispose();
});

test('扫码绑定：生成二维码、轮询确认、只存最小 Cookie 并成功绑定', async () => {
  const mock = qrFetch();
  const state = createCtx(mock.fetchImpl);
  await plugin.setup(state.ctx);
  try {
    await state.commands.get('扫码绑定').handler({ ...PRIVATE, text: '~扫码绑定' }, '');
    assert.equal(state.images.length, 1);
    assert.equal(state.images[0].image.filename, 'miyoushe-qr.png');
    assert.equal(state.images[0].image.contentType, 'image/png');
    const png = pngSize(state.images[0].image.buffer);
    assert.equal(png.width, png.height);
    assert.match(state.replies[0].text, /扫这张二维码绑定/);

    await new Promise((resolve) => setTimeout(resolve, 60));
    const binding = state.store.get(bindingKey('30001'));
    assert.ok(binding);
    assert.equal(binding.uid, '10001');
    assert.equal(binding.nickname, '小测试');
    assert.match(binding.ck, /stoken=stoken-v2/);
    assert.match(binding.ck, /ltoken=ltoken-v/);
    assert.match(binding.ck, /mid=8001/);
    assert.equal(mock.calls.filter((c) => c.url.includes('/app/exchange')).length, 2);
    assert.ok(state.replies.some((r) => r.text.includes('绑定成功啦')));
    for (const reply of state.replies) {
      assert.ok(!/stoken-v2|ltoken-v|cookie-v|9001/.test(reply.text));
    }
  } finally {
    await plugin.dispose();
  }
});

test('群聊扫码绑定不展示昵称/UID，Cookie 私聊监听可绑定、群聊会拒绝', async () => {
  const mock = qrFetch();
  const state = createCtx(mock.fetchImpl);
  await plugin.setup(state.ctx);
  try {
    await state.commands.get('扫码绑定').handler({ ...GROUP, text: '~扫码绑定' }, '');
    await new Promise((resolve) => setTimeout(resolve, 60));
    const binding = state.store.get(bindingKey('30001'));
    assert.equal(binding.uid, '10001');
    assert.ok(state.replies.some((r) => r.text === '绑定成功啦～ 米游社账号已经绑定到这个 QQ 啦。\nCookie 只保存在小鱼这里，不在群里发出来哦～'));
    for (const reply of state.replies) {
      assert.ok(!reply.text.includes('小测试'));
      assert.ok(!reply.text.includes('10001'));
    }
  } finally {
    await plugin.dispose();
  }

  const direct = createCtx(qrFetch().fetchImpl);
  await plugin.setup(direct.ctx);
  try {
    const listener = direct.events.get('message')[0];
    const cookie = 'Cookie: stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001;';
    await listener({ ...PRIVATE, userId: '30002', text: cookie });
    const binding = direct.store.get(bindingKey('30002'));
    assert.ok(binding);
    assert.equal(binding.uid, '10001');
    assert.equal(binding.ck, 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001');
    assert.ok(direct.replies.some((r) => r.text.includes('绑定成功啦')));
    for (const reply of direct.replies) assert.ok(!reply.text.includes('secret-token'));

    const beforeGroupBinding = direct.store.size;
    await listener({ ...PRIVATE, userId: '30003', chatId: 'g-1', groupId: 'g-1', text: cookie });
    assert.equal(direct.store.size, beforeGroupBinding);
    assert.ok(direct.replies.at(-1).text.includes('不要发在群里'));

    await direct.commands.get('扫码绑定').handler({ ...GROUP, text: '~扫码绑定 stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001;' }, 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001;');
    assert.equal(direct.store.size, beforeGroupBinding);
    assert.ok(direct.replies.at(-1).text.includes('不要发在群里'));
  } finally {
    await plugin.dispose();
  }
});

test('签到同步原神与星布谷地结果（无崩铁角色时跳过），不带出 Cookie/Token', async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    calls.push({ path: u.pathname, search: u.search, init });
    if (u.pathname === '/account/ma-cn-session/app/exchange') {
      const body = JSON.parse(init.body);
      return jsonResponse({ retcode: 0, data: { token: { token: body.dst_token_type === 2 ? 'new-ltoken' : 'new-cookie' } } });
    }
    if (u.pathname === '/event/luna/hk4e/info') return jsonResponse({ retcode: 0, data: { total_sign_day: 5, is_sign: false } });
    if (u.pathname === '/event/luna/hk4e/sign') return jsonResponse({ retcode: 0, data: { success: 1 } });
    if (u.pathname === '/binding/api/getUserGameRolesByCookie') {
      if (u.searchParams.get('game_biz') === 'hkrpg_cn') return jsonResponse({ retcode: 0, data: { list: [] } });
      return jsonResponse({ retcode: 0, data: { list: [{ game_uid: '20001', region: 'prod_gf_cn' }] } });
    }
    if (u.pathname === '/event/luna/info') return jsonResponse({ retcode: 0, data: { total_sign_day: 2, is_sign: false } });
    if (u.pathname === '/event/luna/sign') return jsonResponse({ retcode: 0, data: { success: 1 } });
    throw new Error(`unexpected fetch: ${u}`);
  };
  const state = createCtx(fetchImpl);
  await plugin.setup(state.ctx);
  try {
    state.store.set(bindingKey('30004'), {
      uid: '10001', nickname: '小测试', region: 'cn_gf01', ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001', deviceId: 'device-1',
    });
    await state.commands.get('签到').handler({ ...PRIVATE, userId: '30004', text: '~签到' }, '');
    assert.equal(state.replies.length, 2);
    assert.equal(state.replies[0].text, '小鱼去米游社签到啦，稍等一下～');
    assert.equal(state.replies[1].text, '米游社签到结果：\n原神：签到成功 ✅（本月累计 6 天）\n星布谷地：签到成功 ✅（本月累计 3 天）\n崩铁：没有找到角色，跳过啦');

    const signCalls = calls.filter((c) => c.path.endsWith('/sign'));
    assert.equal(signCalls.length, 2);
    assert.match(signCalls[0].init.headers.DS, /^\d+,[A-Za-z0-9]{6},[0-9a-f]{32}$/);
    assert.match(signCalls[0].init.body, /"act_id":"e202311201442471"/);
    assert.match(signCalls[1].init.body, /"act_id":"e202611241658231"/);
    for (const reply of state.replies) assert.ok(!/secret-token|secret-lt|new-ltoken|new-cookie/.test(reply.text));
  } finally {
    await plugin.dispose();
  }
});

test('未绑定签到会自动发二维码；重复扫码绑定会提醒；解除绑定取消轮询', async () => {
  const mock = qrFetch();
  const state = createCtx(mock.fetchImpl, { pollIntervalMs: 50, pollMax: 2 });
  await plugin.setup(state.ctx);
  try {
    await state.commands.get('签到').handler({ ...PRIVATE, userId: '30005', text: '~签到' }, '');
    assert.match(state.replies[0].text, /还没有绑定米游社 Cookie/);
    assert.equal(state.images.length, 1);
    assert.equal(state.images[0].image.contentType, 'image/png');

    await state.commands.get('扫码绑定').handler({ ...PRIVATE, userId: '30005', text: '~扫码绑定' }, '');
    assert.match(state.replies.at(-1).text, /刚才的二维码还在等着扫呢/);

    await state.commands.get('解除绑定').handler({ ...PRIVATE, userId: '30005', text: '~解除绑定' }, '');
    assert.match(state.replies.at(-1).text, /还没有绑定 Cookie/);
    await new Promise((resolve) => setTimeout(resolve, 90));
    assert.equal(state.store.size, 0);
  } finally {
    await plugin.dispose();
  }
});

test('Cookie 格式校验：缺少字段不绑定；支持的 Cookie 前缀可解析', () => {
  const parsed = normCookie('~原神抽卡记录绑定 stuid=9001; stoken=s; ltoken=l; mid=8001');
  assert.equal(parsed.parts.stuid, '9001');
  assert.equal(parsed.parts.stoken, 's');
  assert.equal(parsed.parts.ltoken, 'l');
  const auth = makeAuthCookie(parsed.parts);
  assert.match(auth.cookie, /^stuid=9001; stoken=s; ltoken=l; mid=8001$/);
  assert.throws(() => makeAuthCookie({ stuid: '1', stoken: 's' }), /缺少：ltoken、mid/);
});
