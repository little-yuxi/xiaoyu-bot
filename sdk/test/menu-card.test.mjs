import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMenuCardHtml, MENU_CARD_WIDTH } from 'xiaoyu-bot-plugin-sdk/menu-card';

test('菜单卡模板：标题、分区、命令描述与页脚', () => {
  const html = buildMenuCardHtml({
    title: '测试菜单',
    subtitle: '副标题',
    quote: '一句话介绍',
    sections: [
      {
        title: '怎么用',
        items: [
          { cmd: '~测试 参数', desc: '做一件事' },
          { cmd: '~帮助' },
        ],
      },
    ],
    hints: ['第一条提示', '第二条提示'],
    note: '来试试吧',
    now: new Date('2027-01-02T12:00:00Z'),
    art: null,
  });
  assert.equal(html.includes(`width:${MENU_CARD_WIDTH}px`), true);
  assert.match(html, /测试菜单/);
  assert.match(html, /副标题/);
  assert.match(html, /一句话介绍/);
  assert.match(html, /怎么用/);
  assert.match(html, /~测试 参数/);
  assert.match(html, /做一件事/);
  assert.match(html, /第一条提示/);
  assert.match(html, /来试试吧/);
  assert.match(html, /Created By 小鱼 ｜ 2027-01-02/);
});

test('菜单卡模板：内容会转义，危险标签不会生效', () => {
  const html = buildMenuCardHtml({
    title: '<script>alert(1)</script>',
    sections: [{ title: '<b>分区</b>', items: [{ cmd: '~x & y', desc: '"引号"' }] }],
    hints: '<img src=x onerror=alert(1)>',
    art: null,
    footer: false,
  });
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;b&gt;分区&lt;\/b&gt;/);
  assert.match(html, /~x &amp; y/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.equal(html.includes('Created By 小鱼'), false);
});
