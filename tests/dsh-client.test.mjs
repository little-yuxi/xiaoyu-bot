import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clientSource = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const consoleJs = fs.readFileSync(path.join(ROOT, 'src/web/console.js'), 'utf8');

const fakeReact = {
  createElement: () => null,
  useState: (initial) => [initial, () => {}],
  useCallback: (fn) => fn,
  useEffect: () => {},
};

function loadClientModule() {
  let spec;
  vm.runInNewContext(clientSource, {
    window: { __ModuleLoader__: { load(value) { spec = value; } } },
    console,
    setTimeout,
  }, { filename: 'client.js' });
  assert.ok(spec, 'client.js should call __ModuleLoader__.load');
  return spec;
}

test('client module registers a DSH settings page with only stable services', () => {
  const spec = loadClientModule();
  assert.equal(spec.id, 'xiaoyu-bot');
  const mod = spec.factory((name) => {
    assert.equal(name, 'react');
    return fakeReact;
  });
  assert.deepEqual(Array.from(mod.inject), ['slots', 'remote']);

  const injectedSlots = [];
  const registrations = [];
  mod.apply({
    slots: {
      inject(slot, callback) {
        injectedSlots.push(slot);
        return callback();
      },
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
    },
    remote: { pluginManager: {} },
  });
  assert.deepEqual(injectedSlots, ['settings.section', 'plugins.bundle.config']);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const bundleConfig = registrations.find((entry) => entry.options.name === 'plugins.bundle.config');
  assert.equal(section.options.id, 'xiaoyu-bot');
  assert.equal(section.options.label(), '小鱼机器人');
  assert.equal(typeof section.component, 'function');
  assert.equal(bundleConfig.options.key, 'xiaoyu-bot');
  assert.equal(typeof bundleConfig.component, 'function');
});

test('QQ plugin detection finds enabled conflicts but not xiaoyu-bot itself', () => {
  const spec = loadClientModule();
  const mod = spec.factory(() => fakeReact);
  const bundles = [
    { name: 'xiaoyu-bot', installed: true, enabled: true, description: 'QQ 小鱼机器人' },
    { name: '@deepseek-ai/dsh-qqbot', installed: true, enabled: true, meta: { title: { zh: 'QQ 官方机器人' } } },
    { name: 'dsh-qq-access', installed: true, enabled: true, description: '通过 NapCat 接入 QQ 并扫码登录' },
    { name: 'dsh-something', installed: true, enabled: true, description: '无关的插件' },
    { name: 'dsh-qq-disabled', installed: true, enabled: false, description: 'OneBot 11' },
    { name: 'not-installed', installed: false, enabled: true, description: 'QQ' },
  ];
  const conflicts = mod.__test.findQqConflicts(bundles);
  assert.deepEqual(conflicts.map((bundle) => bundle.name), ['@deepseek-ai/dsh-qqbot', 'dsh-qq-access']);
  assert.equal(mod.__test.canShareOneBot(conflicts), true);
  assert.equal(mod.__test.canShareOneBot(conflicts.slice(0, 1)), false);
});

test('package exposes the client entry, matching DSH icon, and console avatar file', () => {
  assert.equal(packageJson.exports['./client'], './client.js');
  assert.equal(packageJson.exports['./icon'], './icon.jpg');
  assert.equal(packageJson.exports['./package.json'], './package.json');
  assert.equal(packageJson.icon, 'icon.jpg');
  assert.equal(packageJson.dsh.client.platform, 'web');
  assert.ok(packageJson.files.includes('client.js'));
  assert.ok(packageJson.files.includes('icon.jpg'));
  assert.ok(fs.existsSync(path.join(ROOT, 'icon.jpg')));
  assert.ok(fs.statSync(path.join(ROOT, 'icon.jpg')).size <= 256 * 1024);
  assert.ok(fs.existsSync(path.join(ROOT, 'src/web/icons/avatar.jpg')));
});

test('DSH overview document is written in Chinese and mentions the QQ settings entry', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs/DSH_PLUGIN.md'), 'utf8');
  assert.match(doc, /# 小鱼机器人的 DSH 插件/);
  assert.match(doc, /QQ 接入/);
  assert.match(doc, /plugin-data\/xiaoyu-bot/);
  assert.match(doc, /admin-token/);
  assert.doesNotMatch(doc, /^# XiaoyuBot as a DSH plugin/);
});

test('console supports hash deep links including #qq', () => {
  assert.match(consoleJs, /function tabFromHash\(\)/);
  assert.match(consoleJs, /let activeTab = tabFromHash\(\) \|\| 'home'/);
  assert.match(consoleJs, /TAB_NAMES = \['home', 'qq'/);
  assert.match(consoleJs, /addEventListener\('hashchange'/);
});
