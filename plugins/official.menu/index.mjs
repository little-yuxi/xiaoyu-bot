import { renderMenuCardHtml } from './lib/render-html.mjs'

const GAME_PLUGIN_IDS = ['official.guide', 'official.calendar', 'official.catalog', 'official.miyoushe']

function resolvePack (packs, query) {
  const raw = String(query || '').trim()
  const key = raw.toLowerCase()
  if (!key) return null
  const exact = packs.find((pack) => [pack.id, pack.game, pack.name, ...(pack.aliases || [])]
    .some((value) => String(value || '').toLowerCase() === key))
  if (exact) return exact
  return packs.find((pack) => {
    const names = [pack.game, ...(pack.aliases || [])].map((value) => String(value || '').toLowerCase()).filter(Boolean)
    return names.some((value) => value.length > 1 && (raw.includes(value) || key.includes(value) || value.includes(key)))
  }) || null
}

function assetsStatus (ctx) {
  if (!ctx.assetPacks) return null
  try {
    return ctx.assetPacks.status()
  } catch {
    return null
  }
}

function textMenu (ctx) {
  const cmds = ctx.listCommands().filter((cmd) => !cmd.disabled && !cmd.permission && !GAME_PLUGIN_IDS.includes(cmd.pluginId));
  const lines = ['🐟 小鱼机器人指令菜单'];
  for (const cmd of cmds) {
    const alias = cmd.aliases?.length ? `（别名：${cmd.aliases.join('、')}）` : '';
    lines.push(`· ~${cmd.name} ${cmd.usage ? `${cmd.usage} ` : ''}— ${cmd.description || '暂无说明'}${alias}`);
  }
  const plugins = ctx.listPlugins();
  const status = assetsStatus(ctx);
  const installedGames = status ? status.packs.filter((p) => p.installed && p.id !== 'common') : [];
  if (status) {
    lines.push('', installedGames.length
      ? `🎮 已装游戏素材包：${installedGames.map((p) => p.name).join('、')}`
      : '🎮 还没装游戏素材包 — 发 ~游戏包 看清单和大小，主人私聊发 ~下载 原神（或崩铁 / 绝区零 / 星布谷地）');
  }
  if (plugins.some((p) => p.id === 'official.calendar')) {
    lines.push('· ~日历 原神 / ~原神日历（崩铁、绝区零、星布谷地同理） — 游戏活动、卡池与深渊日历');
  }
  if (plugins.some((p) => p.id === 'official.guide')) {
    lines.push('· ~女皇攻略 / ~原神女皇攻略 — 角色攻略卡（崩铁：~崩铁艾莲攻略；绝区零：~绝区零艾莲攻略）');
  }
  if (plugins.some((p) => p.id === 'official.catalog')) {
    lines.push('· ~雾切 / ~绝缘 / ~仙跳墙（或 ~武器 雾切 / ~圣遗物 绝缘 / ~料理 仙跳墙） — 原神图鉴卡');
    lines.push('· ~星海巡航 / ~过客（或 ~光锥 星海巡航 / ~遗器 过客） — 崩铁图鉴卡');
    lines.push('· ~若陀龙王 / ~火深渊法师（或 ~怪物 若陀龙王） — 原神怪物图鉴卡');
    lines.push('· ~银鬃近卫 / ~可可利亚（或 ~崩铁怪物 银鬃近卫） — 崩铁怪物图鉴卡');
    lines.push('· ~星布谷地 云果 / ~植物 胡萝卜（也可 ~生物/~菜肴/~家具/~服饰/~友邻 名称） — 星布谷地六类图鉴卡');
  }
  if (plugins.some((p) => p.id === 'official.miyoushe')) {
    lines.push('· ~原神名片 / ~原神抽卡记录 / ~签到 / ~扫码绑定 — 米游社角色面板与每日签到（崩铁、绝区零、星布谷地同理）');
    lines.push('· ~自动签到 开/关 / ~体力提醒 开/关 / ~体力 — 自动签到、体力溢出提醒（群里@你）与体力便笺');
  }
  lines.push('', `已启用插件：${plugins.length ? plugins.map((p) => `${p.name}@${p.version}`).join('、') : '无'}`);
  lines.push('提示：如果你改了指令前缀，把 ~ 换成你设置的前缀即可。');
  return lines.join('\n');
}

export default {
  async setup(ctx) {
    ctx.command('help', {
      aliases: ['menu', '菜单', '帮助'],
      description: '查看当前可用的指令',
      usage: '~help',
      async handler() {
        const plugins = ctx.listPlugins();
        try {
          const png = await renderMenuCardHtml({ commands: ctx.listCommands(), plugins });
          return { image: { filename: 'menu.png', buffer: png, contentType: 'image/png' } };
        } catch (err) {
          ctx.logger.warn('HTML 菜单卡失败，改用文字菜单：', err?.message || err);
          return textMenu(ctx);
        }
      },
    });
    ctx.command('游戏包', {
      aliases: ['素材包', '游戏素材包'],
      description: '查看游戏素材包清单、大小和下载状态',
      usage: '~游戏包',
      handler() {
        const status = assetsStatus(ctx);
        if (!status) return '当前版本还没有按需素材包管理～';
        if (status.metaError) return `❌ ${status.metaError}`;
        const lines = ['🎮 游戏素材包（按游戏下载，不用一次装全部）'];
        for (const pack of status.packs) {
          const state = pack.installed ? '✅ 已安装' : (pack.installing ? '⏳ 下载中' : '⬇️ 未安装');
          lines.push(`· ${state} ${pack.name}（${pack.sizeText}）${pack.description ? ` — ${pack.description}` : ''}`);
        }
        const op = status.operation;
        if (op) {
          const current = status.packs.find((p) => p.id === op.current)?.name || op.current || op.target;
          const percent = op.total ? ` ${Math.min(100, Math.round((op.received / op.total) * 100))}%` : '';
          lines.push('', `⏳ 正在处理「${current}」（${op.phase}${percent}）${op.queue?.length ? `，队列：${op.queue.join(' → ')}` : ''}`);
        }
        if (status.legacy?.present) lines.push('', 'ℹ️ 还检测到旧版全量素材，正在继续使用；装好新游戏包后优先用新包。');
        lines.push('', '下载方式：');
        lines.push('· 主人私聊发 ~下载 原神 / 崩铁 / 绝区零 / 星布谷地（公共底座自动带上）');
        lines.push('· 或打开控制台「插件 → 游戏素材包」点下载；进度也在这里看');
        lines.push('装好对应游戏包后，游戏的图鉴、攻略、米游社名片和日历指令才会生效～');
        return lines.join('\n');
      },
    });
    ctx.command('下载', {
      aliases: ['下载素材'],
      description: '按游戏下载素材包（主人）',
      usage: '~下载 原神|崩铁|绝区零|星布谷地',
      permission: 'owner',
      handler(message, args) {
        if (!ctx.assetPacks) return '当前版本还没有按需素材包管理～';
        const packs = ctx.assetPacks.list();
        const pack = resolvePack(packs, args);
        if (!pack) return '要下载哪个游戏包呀？可选：原神 / 崩铁 / 绝区零 / 星布谷地（发 ~游戏包 看大小）';
        try {
          const result = ctx.assetPacks.install(pack.id);
          if (result.alreadyInstalled) return `「${pack.name}」已经装好了～`;
          const queueNames = (result.queue || []).map((id) => packs.find((p) => p.id === id)?.name || id).join(' → ');
          return `⬇️ 开始下载 ${queueNames}（${pack.sizeText}）...下完解压后对应游戏指令就能用啦，进度可以发 ~游戏包 或到控制台「插件 → 游戏素材包」看～`;
        } catch (err) {
          return `❌ 没开始下载：${err.message}`;
        }
      },
    });
    ctx.command('卸载', {
      aliases: ['卸载素材'],
      description: '卸载一个游戏素材包（主人）',
      usage: '~卸载 原神',
      permission: 'owner',
      async handler(message, args) {
        if (!ctx.assetPacks) return '当前版本还没有按需素材包管理～';
        const packs = ctx.assetPacks.list();
        const pack = resolvePack(packs, args);
        if (!pack) return '要卸载哪个游戏包呀？发 ~游戏包 看已装的包～';
        try {
          const result = await ctx.assetPacks.remove(pack.id);
          return result.removed ? `🗑️ 已卸载「${pack.name}」的素材。` : `「${pack.name}」本来就没装～`;
        } catch (err) {
          return `❌ 没卸载：${err.message}`;
        }
      },
    });
    ctx.command('status', {
      aliases: ['状态'],
      description: '查看小鱼机器人运行状态',
      usage: '~status',
      async handler() {
        const plugins = ctx.listPlugins();
        const status = assetsStatus(ctx);
        const gameNames = status ? status.packs.filter((p) => p.installed && p.id !== 'common').map((p) => p.name) : [];
        return [
          '🐟 小鱼机器人运行中',
          `当前指令：${ctx.listCommands().filter((cmd) => !cmd.disabled).length} 个`,
          `已启用插件：${plugins.map((p) => p.name).join('、') || '无'}`,
          `游戏素材包：${gameNames.length ? gameNames.join('、') : '还没装（~游戏包 看清单）'}`,
        ].join('\n');
      },
    });
  },
};
