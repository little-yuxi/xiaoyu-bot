export default {
  async setup(ctx) {
    ctx.command('help', {
      aliases: ['menu', '菜单', '帮助'],
      description: '查看当前可用的指令',
      usage: '~help',
      async handler() {
        const cmds = ctx.listCommands().filter((cmd) => cmd.pluginId !== 'official.guide');
        const lines = ['🐟 小鱼机器人指令菜单'];
        for (const cmd of cmds) {
          const alias = cmd.aliases?.length ? `（别名：${cmd.aliases.join('、')}）` : '';
          lines.push(`· ~${cmd.name} ${cmd.usage ? `${cmd.usage} ` : ''}— ${cmd.description || '暂无说明'}${alias}`);
        }
        const plugins = ctx.listPlugins();
        if (plugins.some((p) => p.id === 'official.guide')) {
          lines.push('· ~女皇攻略 / ~原神女皇攻略 — 角色攻略卡（崩铁：~崩铁艾莲攻略；绝区零：~绝区零艾莲攻略）');
        }
        lines.push('', `已启用插件：${plugins.length ? plugins.map((p) => `${p.name}@${p.version}`).join('、') : '无'}`);
        lines.push('提示：如果你改了指令前缀，把 ~ 换成你设置的前缀即可。');
        return lines.join('\n');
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
          `当前指令：${ctx.listCommands().length} 个`,
          `已启用插件：${plugins.map((p) => p.name).join('、') || '无'}`,
        ].join('\n');
      },
    });
  },
};
