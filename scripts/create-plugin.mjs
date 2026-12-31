#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const targetArg = args.find((a) => !a.startsWith('--'));
const flag = (name, fallback = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
if (!targetArg) {
  console.error('用法：node scripts/create-plugin.mjs ../my-plugin [--id demo.echo] [--name "示例回显"]');
  process.exit(2);
}
const target = path.resolve(process.cwd(), targetArg);
const readable = path.basename(target).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'demo.echo';
const id = flag('id', `local.${readable}`);
const name = flag('name', '示例回显');
if (!/^[a-z0-9][a-z0-9._-]{1,70}$/.test(id)) {
  console.error('插件 id 非法：需要小写字母数字，可带 ._-，长度 2-71');
  process.exit(2);
}
if (fs.existsSync(target) && fs.readdirSync(target).length) {
  console.error(`目标目录非空：${target}`);
  process.exit(2);
}
fs.mkdirSync(path.join(target, 'test'), { recursive: true });
const manifest = {
  apiVersion: '1', id, name, version: '0.1.0', description: '一个可编辑的小鱼机器人示例插件：回复 hello 指令。',
  author: '你的名字', license: 'MIT', entry: './index.mjs',
  permissions: ['messages:read', 'messages:send'],
};
const index = `// 小鱼机器人插件入口。改这里的 description、指令名和回复就能做自己的功能。
export default {
  setup(ctx) {
    ctx.command('hello', {
      description: '示例：打个招呼（支持 ~/ / 等前缀）',
      usage: '~hello [名字]',
      handler: async (message, args) => {
        const who = String(args || '').trim() || '朋友';
        await ctx.reply(message, \`你好，\${who}！这里是 \${ctx.manifest.name}。\`);
      },
    });
    ctx.on('notice', (notice) => {
      // 不需要处理通知时，删掉这一段即可；只有声明了 messages:read 才能监听。
      void notice;
    });
  },
};
`;
const testFile = `import test from 'node:test';
import assert from 'node:assert/strict';
import plugin from '../index.mjs';

test('示例插件注册 hello 指令', async () => {
  const commands = {};
  const ctx = {
    manifest: { name: '${name}' },
    command(name, definition) { commands[name] = definition; },
    on() {},
    reply: async (_message, text) => text,
  };
  plugin.setup(ctx);
  assert.ok(commands.hello);
  assert.equal(await commands.hello.handler({}, '小鱼机器人'), '你好，小鱼机器人！这里是 ${name}。');
});
`;
fs.writeFileSync(path.join(target, 'plugin.json'), JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(path.join(target, 'index.mjs'), index);
fs.writeFileSync(path.join(target, 'test', 'plugin.test.mjs'), testFile);
fs.writeFileSync(path.join(target, 'README.md'), `# ${name}\n\n小鱼机器人插件 \`${id}\`。\n\n1. 编辑 \`index.mjs\` 改指令和回复。\n2. 编辑 \`plugin.json\` 改名称、版本、权限；不要加用不到的权限。\n3. 安装：把目录放进小鱼机器人 \`plugins/\` 下（本地开发），或按插件仓的 packages/* 方式 npm 发包后作为依赖安装。重启或在控制台“插件”里启用。\n4. 测试：\`node --test\`（或 \`node --test test/plugin.test.mjs\`）。\n\n指令在任意配置的前缀 + 指令名下可用（默认 \`~hello\`）。\n`);
console.log(`已创建插件模板：${target}\n  id: ${id}\n  下一步：cd ${target} && node --test test/plugin.test.mjs`);
