import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import plugin, { bindingKey } from '../plugins/official.miyou/lib/miyoushe.mjs';
import { HSR_SIGN_ACT, SIGN_SALT, genDs } from '../plugins/official.miyou/lib/miyoushe/mihoyo.mjs';

const PRIVATE = { userId: '30004', chatId: '30004', groupId: null };
const BINDING = {
  uid: '10001', nickname: '小测试', region: 'cn_gf01',
  ck: 'stuid=9001; stoken=secret-token; ltoken=secret-lt; mid=8001',
  deviceId: 'device-1',
};
const HSR_ROLE = { game_biz: 'hkrpg_cn', game_uid: '150403095', region: 'prod_gf_cn', nickname: '星穹旅人' };
const AWARDS = {
  retcode: 0,
  data: { awards: [{ name: '星琼', cnt: 20 }, { name: '漫游指南', cnt: 2 }, { name: '信用点', cnt: 5000 }] },
};
const HSR_LINE_PREFIX = '米游社签到结果：\n原神：签到成功 ✅（本月累计 5 天）\n星布谷地：没有找到角色，跳过啦\n';

function jsonResponse (data) {
  return { ok: true, json: async () => data };
}

function createCtx (fetchImpl, config = {}) {
  const commands = new Map();
  const events = new Map();
  const replies = [];
  const images = [];
  const store = new Map();
  const ctx = {
    config: { pollIntervalMs: 1, pollMax: 2, qrTtlMs: 5000, qrPixelSize: 240, ...config },
    command (name, def) { commands.set(name, { name, ...def }); },
    on (event, handler) {
      const list = events.get(event) || [];
      list.push(handler);
      events.set(event, list);
    },
    async reply (message, text) { replies.push({ message, text: String(text) }); },
    async sendImage (message, image) { images.push({ message, image }); },
    storage: {
      async get (k) { return store.get(k); },
      async set (k, v) { store.set(k, v); },
      async delete (k) { store.delete(k); },
      async keys () { return [...store.keys()]; },
    },
    fetch: fetchImpl,
    logger: { warn () {}, error () {}, info () {}, debug () {} },
  };
  return { ctx, commands, events, replies, images, store };
}

function signFetch ({
  hsrRoles = [HSR_ROLE],
  hygRoles = [],
  hsrInfo = { retcode: 0, data: { total_sign_day: 12, is_sign: false } },
  hsrSign = { retcode: 0, data: { success: 1 } },
  hsrHome = AWARDS,
  cardList = [],
} = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    calls.push({ url: String(url), path: u.pathname, search: u.search, u, init });
    if (u.pathname === '/account/ma-cn-session/app/exchange') {
      const body = JSON.parse(init.body);
      return jsonResponse({ retcode: 0, data: { token: { token: body.dst_token_type === 2 ? 'new-ltoken' : 'new-cookie' } } });
    }
    if (u.pathname === '/binding/api/getUserGameRolesByCookie') {
      const biz = u.searchParams.get('game_biz');
      if (biz === 'hkrpg_cn') return jsonResponse({ retcode: 0, data: { list: hsrRoles } });
      if (biz === 'hyg_cn') return jsonResponse({ retcode: 0, data: { list: hygRoles } });
      return jsonResponse({ retcode: 0, data: { list: [] } });
    }
    if (u.pathname === '/event/luna/hk4e/info') return jsonResponse({ retcode: 0, data: { total_sign_day: 4, is_sign: false } });
    if (u.pathname === '/event/luna/hk4e/sign') return jsonResponse({ retcode: 0, data: { success: 1 } });
    if (u.pathname === '/event/luna/info') {
      if (u.searchParams.get('act_id') === HSR_SIGN_ACT) return jsonResponse(hsrInfo);
      return jsonResponse({ retcode: 0, data: { total_sign_day: 2, is_sign: false } });
    }
    if (u.pathname === '/event/luna/sign') {
      const body = JSON.parse(init.body || '{}');
      if (body.act_id === HSR_SIGN_ACT) return jsonResponse(hsrSign);
      return jsonResponse({ retcode: 0, data: { success: 1 } });
    }
    if (u.pathname === '/event/luna/home') {
      if (u.searchParams.get('act_id') === HSR_SIGN_ACT) return jsonResponse(hsrHome);
      throw new Error(`unexpected home: ${u}`);
    }
    if (u.pathname === '/game_record/card/wapi/getGameRecordCard') {
      return jsonResponse({ retcode: 0, data: { list: cardList } });
    }
    if (u.pathname === '/account/ma-cn-passport/app/createQRLogin') {
      return jsonResponse({ retcode: 0, data: { url: 'https://user.mihoyou.com/qr?ticket=ticket-1', ticket: 'ticket-1' } });
    }
    throw new Error(`unexpected fetch: ${u}`);
  };
  return { fetchImpl, calls };
}

function md5 (s) {
  return crypto.createHash('md5').update(s).digest('hex');
}

function assertFixedSaltDs (call, query, body) {
  const ds = String(call.init.headers.DS || '');
  const [t, r, hash] = ds.split(',');
  assert.match(t, /^\d+$/);
  assert.match(r, /^[A-Za-z0-9]{6}$/);
  assert.equal(hash, md5(`salt=${SIGN_SALT}&t=${t}&r=${r}&b=${body}&q=${query}`));
  assert.notEqual(hash, md5(`salt=another-salt&t=${t}&r=${r}&b=${body}&q=${query}`));
}

async function runBoundSign (fetchImpl) {
  const state = createCtx(fetchImpl);
  await plugin.setup(state.ctx);
  state.store.set(bindingKey(PRIVATE.userId), { ...BINDING });
  await state.commands.get('签到').handler({ ...PRIVATE, text: '~签到' }, '');
  return state;
}

function hsrSignCalls (calls) {
  return calls.filter((c) => c.path.startsWith('/event/luna/') && (
    c.u.searchParams.get('act_id') === HSR_SIGN_ACT || JSON.parse(c.init.body || '{}').act_id === HSR_SIGN_ACT
  ));
}

test('崩铁签到成功：固定盐 DS、签到 body、今日奖励与昵称', async () => {
  const mock = signFetch();
  const state = await runBoundSign(mock.fetchImpl);
  try {
    assert.equal(state.replies.length, 2);
    assert.equal(state.replies[0].text, '小鱼去米游社签到啦，稍等一下～');
    assert.equal(state.replies[1].text, HSR_LINE_PREFIX + '崩铁：签到成功 ✅（本月累计 13 天）｜开拓者：星穹旅人｜今日奖励：星琼×20');

    const roleCall = mock.calls.find((c) => c.path === '/binding/api/getUserGameRolesByCookie' && c.u.searchParams.get('game_biz') === 'hkrpg_cn');
    assert.ok(roleCall);
    assert.equal(roleCall.init.headers['x-rpc-signgame'], 'hkrpg');

    const infoQuery = `lang=zh-cn&act_id=${HSR_SIGN_ACT}&uid=150403095&region=prod_gf_cn`;
    const info = mock.calls.find((c) => c.path === '/event/luna/info' && c.u.searchParams.get('act_id') === HSR_SIGN_ACT);
    assert.ok(info);
    assert.equal(info.search, `?${infoQuery}`);
    assert.equal(info.init.headers['x-rpc-signgame'], 'hkrpg');
    assertFixedSaltDs(info, infoQuery, '');

    const sign = mock.calls.find((c) => c.path === '/event/luna/sign' && JSON.parse(c.init.body || '{}').act_id === HSR_SIGN_ACT);
    assert.ok(sign);
    assert.deepEqual(JSON.parse(sign.init.body), { act_id: HSR_SIGN_ACT, region: 'prod_gf_cn', uid: '150403095', lang: 'zh-cn' });
    assert.equal(sign.init.headers['x-rpc-signgame'], 'hkrpg');
    assertFixedSaltDs(sign, infoQuery, sign.init.body);

    const homeQuery = `act_id=${HSR_SIGN_ACT}&lang=zh-cn`;
    const home = mock.calls.find((c) => c.path === '/event/luna/home');
    assert.ok(home);
    assert.equal(home.search, `?${homeQuery}`);
    assert.equal(home.init.headers['x-rpc-signgame'], 'hkrpg');
    assertFixedSaltDs(home, homeQuery, '');

    for (const reply of state.replies) assert.ok(!/secret-token|secret-lt|new-ltoken|new-cookie/.test(reply.text));
  } finally {
    await plugin.dispose();
  }
});

test('崩铁今天已签到：不重复 POST，仍带昵称和今日奖励', async () => {
  const mock = signFetch({ hsrInfo: { retcode: 0, data: { total_sign_day: 9, is_sign: true } } });
  const state = await runBoundSign(mock.fetchImpl);
  try {
    assert.equal(state.replies[1].text, HSR_LINE_PREFIX + '崩铁：今天已经签到过啦（本月累计 9 天）｜开拓者：星穹旅人｜今日奖励：信用点×5000');
    assert.equal(mock.calls.filter((c) => c.path === '/event/luna/sign' && JSON.parse(c.init.body || '{}').act_id === HSR_SIGN_ACT).length, 0);
  } finally {
    await plugin.dispose();
  }
});

test('崩铁签到接口返回已签到（-5003）时按重复处理', async () => {
  const mock = signFetch({
    hsrInfo: { retcode: 0, data: { total_sign_day: 5, is_sign: false } },
    hsrSign: { retcode: -5003, message: 'already signed' },
  });
  const state = await runBoundSign(mock.fetchImpl);
  try {
    assert.equal(state.replies[1].text, HSR_LINE_PREFIX + '崩铁：今天已经签到过啦（本月累计 5 天）｜开拓者：星穹旅人｜今日奖励：漫游指南×2');
    assert.equal(hsrSignCalls(mock.calls).filter((c) => c.path === '/event/luna/sign').length, 1);
  } finally {
    await plugin.dispose();
  }
});

test('崩铁没有角色：跳过且不请求崩铁签到', async () => {
  const mock = signFetch({ hsrRoles: [] });
  const state = await runBoundSign(mock.fetchImpl);
  try {
    assert.equal(state.replies[1].text, HSR_LINE_PREFIX + '崩铁：没有找到角色，跳过啦');
    assert.equal(hsrSignCalls(mock.calls).length, 0);
    assert.ok(mock.calls.some((c) => c.path === '/binding/api/getUserGameRolesByCookie' && c.u.searchParams.get('game_biz') === 'hkrpg_cn'));
  } finally {
    await plugin.dispose();
  }
});

test('崩铁签到失败不影响原神与星布谷地', async () => {
  const mock = signFetch({
    hsrInfo: { retcode: -100, message: '登录失效' },
    hygRoles: [{ game_biz: 'hyg_cn', game_uid: '20001', region: 'prod_gf_cn', nickname: '谷地小星' }],
  });
  const state = await runBoundSign(mock.fetchImpl);
  try {
    assert.equal(state.replies[1].text, '米游社签到结果：\n原神：签到成功 ✅（本月累计 5 天）\n星布谷地：签到成功 ✅（本月累计 3 天）\n崩铁：❌ 登录态过期了，重新发一次「~扫码绑定」绑定吧～');
  } finally {
    await plugin.dispose();
  }
});

test('未绑定签到：发二维码且不发起崩铁请求', async () => {
  const mock = signFetch();
  const state = createCtx(mock.fetchImpl, { pollIntervalMs: 100000 });
  await plugin.setup(state.ctx);
  try {
    await state.commands.get('签到').handler({ ...PRIVATE, userId: '30006', text: '~签到' }, '');
    assert.equal(state.replies.length, 1);
    assert.match(state.replies[0].text, /还没有绑定米游社 Cookie/);
    assert.equal(state.images.length, 1);
    assert.equal(mock.calls.filter((c) => c.path.startsWith('/event/luna/')).length, 0);
  } finally {
    await plugin.dispose();
  }
});

test('崩铁角色列表没昵称时，用记录卡接口兜底（DS 也用固定盐）', async () => {
  const mock = signFetch({
    hsrRoles: [{ game_biz: 'hkrpg_cn', game_uid: '150403095', region: 'prod_gf_cn' }],
    cardList: [{ game_role_id: '150403095', nickname: '回退昵称' }, { game_role_id: '150403096', nickname: '其他角色' }],
  });
  const state = await runBoundSign(mock.fetchImpl);
  try {
    assert.equal(state.replies[1].text, HSR_LINE_PREFIX + '崩铁：签到成功 ✅（本月累计 13 天）｜开拓者：回退昵称｜今日奖励：星琼×20');
    const card = mock.calls.find((c) => c.path === '/game_record/card/wapi/getGameRecordCard');
    assert.ok(card);
    assert.equal(card.search, '?uid=9001');
    assertFixedSaltDs(card, 'uid=9001', '');
  } finally {
    await plugin.dispose();
  }
});

test('崩铁 DS 使用固定盐，签名公式可复算', () => {
  assert.equal(HSR_SIGN_ACT, 'e202304121516551');
  assert.equal(SIGN_SALT, 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs');
  const query = `act_id=${HSR_SIGN_ACT}`;
  const body = '{"a":1}';
  const ds = genDs(SIGN_SALT, { body, query, kind: 'alnum' });
  const [t, r, hash] = ds.split(',');
  assert.match(r, /^[A-Za-z0-9]{6}$/);
  assert.equal(hash, md5(`salt=${SIGN_SALT}&t=${t}&r=${r}&b=${body}&q=${query}`));
  assert.notEqual(hash, md5(`salt=random-salt&t=${t}&r=${r}&b=${body}&q=${query}`));
});
