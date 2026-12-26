import { renderMenuCardHtml } from './lib/render-html.mjs'

function textMenu (ctx) {
  const cmds = ctx.listCommands().filter((cmd) => !cmd.disabled && !cmd.permission && !['official.guide', 'official.calendar', 'official.catalog'].includes(cmd.pluginId));
  const lines = ['🐟 小鱼机器人指令菜单'];
  for (const cmd of cmds) {
    const alias = cmd.aliases?.length ? `（别名：${cmd.aliases.join('、')}）` : '';
    lines.push(`· ~${cmd.name} ${cmd.usage ? `${cmd.usage} ` : ''}— ${cmd.description || '暂无说明'}${alias}`);
  }
  const plugins = ctx.listPlugins();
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
    ctx.command('status', {
      aliases: ['状态'],
      description: '查看小鱼机器人运行状态',
      usage: '~status',
      async handler() {
        const plugins = ctx.listPlugins();
        return [
          '🐟 小鱼机器人运行中',
          `当前指令：${ctx.listCommands().filter((cmd) => !cmd.disabled).length} 个`,
          `已启用插件：${plugins.map((p) => p.name).join('、') || '无'}`,
        ].join('\n');
      },
    });
  },
};
