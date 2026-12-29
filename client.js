window.__ModuleLoader__.load({
  id: 'xiaoyu-bot',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const CONSOLE_QQ_URL = 'http://127.0.0.1:8730/console/#qq';
    const CONSOLE_URL = 'http://127.0.0.1:8730/console/';
    const CONSOLE_SETTINGS_URL = 'http://127.0.0.1:8730/console/#settings';
    const QQ_PLUGIN_RE = /(?:^|[^a-z])(?:qqbot|qq)(?:[^a-z]|$)|onebot|napcat|aurabot|qfish/i;

    const styles = {
      wrap: { color: 'var(--dsw-alias-label-primary, inherit)', maxWidth: '760px', padding: '4px 2px', fontSize: '14px', lineHeight: 1.75 },
      eyebrow: { color: 'var(--dsw-alias-label-secondary, inherit)', opacity: 0.8, fontSize: '12px', letterSpacing: '0.08em', fontWeight: 600 },
      title: { margin: '4px 0 6px', fontSize: '22px', fontWeight: 700 },
      lead: { margin: '0 0 4px' },
      muted: { margin: '4px 0', color: 'var(--dsw-alias-label-secondary, inherit)', opacity: 0.85, fontSize: '13px' },
      row: { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginTop: '14px' },
      smallRow: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginTop: '10px' },
      primary: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '8px 16px', borderRadius: '10px', border: '1px solid transparent', background: 'var(--dsw-alias-button-primary-fill, #4d92f5)', color: 'var(--dsw-alias-label-on-color, #fff)', textDecoration: 'none', fontSize: '14px', fontWeight: 600, cursor: 'pointer' },
      secondary: { padding: '8px 14px', borderRadius: '10px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))', background: 'transparent', color: 'inherit', fontSize: '13px', cursor: 'pointer' },
      danger: { padding: '8px 14px', borderRadius: '10px', border: '1px solid var(--dsw-alias-state-error-primary, rgba(220,60,60,0.5))', background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.1))', color: 'var(--dsw-alias-label-error, inherit)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' },
      rule: { height: '1px', margin: '22px 0 16px', background: 'var(--dsw-alias-border-l2, rgba(128,128,128,0.25))' },
      heading: { margin: '0 0 8px', fontSize: '16px', fontWeight: 600 },
      ok: { margin: '6px 0', color: 'var(--dsw-alias-state-success-primary, inherit)', fontWeight: 600 },
      error: { margin: '8px 0', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--dsw-alias-state-error-primary, rgba(200,60,60,0.5))', background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.08))' },
      warn: { margin: '0 0 8px', lineHeight: 1.7 },
      box: { margin: '12px 0 4px', padding: '14px 16px', borderRadius: '12px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))', background: 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,0.06))' },
      list: { display: 'flex', flexWrap: 'wrap', gap: '6px', margin: '8px 0' },
      tag: { padding: '2px 8px', borderRadius: '999px', background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.12))', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))', fontSize: '12px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
      options: { margin: '10px 0 0', paddingLeft: '20px' },
      option: { marginBottom: '12px' },
      optionText: { margin: '2px 0 6px', color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: '13px' },
      notice: { margin: '10px 0 0', fontSize: '13px', fontWeight: 600 },
      confirm: { marginTop: '8px', padding: '10px 12px', borderRadius: '10px', border: '1px dashed var(--dsw-alias-border-l2, rgba(128,128,128,0.35))' },
    };

    function errorText(err) {
      if (!err) return '未知错误';
      if (typeof err === 'string') return err;
      return err.message || err.code || '未知错误';
    }

    function localizedText(value) {
      if (typeof value === 'string') return value;
      if (!value || typeof value !== 'object') return '';
      for (const key of ['zh', 'zh-CN', 'zh-Hans', 'en']) {
        if (typeof value[key] === 'string' && value[key]) return value[key];
      }
      for (const item of Object.values(value)) {
        if (typeof item === 'string' && item) return item;
      }
      return '';
    }

    function bundleLabel(bundle) {
      const title = localizedText(bundle && bundle.meta && bundle.meta.title);
      if (!title) return (bundle && bundle.name) || '';
      return title === bundle.name ? title : `${title}（${bundle.name}）`;
    }

    function bundleText(bundle) {
      try {
        return JSON.stringify(bundle);
      } catch {
        return `${(bundle && bundle.name) || ''} ${(bundle && bundle.description) || ''}`;
      }
    }

    function findQqConflicts(bundles) {
      return (Array.isArray(bundles) ? bundles : []).filter((bundle) => {
        if (!bundle || !bundle.installed || !bundle.enabled) return false;
        if (bundle.name === 'xiaoyu-bot') return false;
        return QQ_PLUGIN_RE.test(bundleText(bundle));
      });
    }

    function canShareOneBot(conflicts) {
      return (Array.isArray(conflicts) ? conflicts : []).some((bundle) => /onebot|napcat/i.test(bundleText(bundle)));
    }

    function ConsoleConnection() {
      return h('div', { style: styles.wrap },
        h('div', { style: styles.eyebrow }, '小鱼机器人'),
        h('h2', { style: styles.title }, '控制台连接'),
        h('p', { style: styles.lead }, '外观、指令卡片背景、管理员口令和 QQ 接入等，都在小鱼机器人的网页控制台里设置。'),
        h('div', { style: styles.row },
          h('a', { href: CONSOLE_SETTINGS_URL, target: '_blank', rel: 'noopener noreferrer', style: styles.primary }, '打开控制台设置'),
          h('a', { href: CONSOLE_URL, target: '_blank', rel: 'noopener noreferrer', style: styles.secondary }, '打开控制台首页'),
          h('a', { href: CONSOLE_QQ_URL, target: '_blank', rel: 'noopener noreferrer', style: styles.secondary }, 'QQ 接入'),
        ),
        h('p', { style: styles.muted }, '控制台默认地址是 http://127.0.0.1:8730/console/；第一次打开时会要求设置管理员口令。如果改过端口，请把地址里的 8730 换成实际端口。'),
      );
    }

    return {
      inject: ['slots', 'remote'],
      apply(ctx) {
        function Section() {
          const [bundles, setBundles] = React.useState(null);
          const [loading, setLoading] = React.useState(true);
          const [error, setError] = React.useState('');
          const [notice, setNotice] = React.useState('');
          const [confirming, setConfirming] = React.useState(false);
          const [busy, setBusy] = React.useState(false);

          const refresh = React.useCallback(async () => {
            setLoading(true);
            setError('');
            try {
              let manager = ctx.remote && ctx.remote.pluginManager;
              for (let i = 0; !manager && i < 5; i += 1) {
                await new Promise((resolve) => setTimeout(resolve, 160));
                manager = ctx.remote && ctx.remote.pluginManager;
              }
              if (!manager || typeof manager.listBundles !== 'function') {
                throw new Error('当前 DSH 没有提供插件列表接口，请到 DSH 插件页手动确认');
              }
              const result = await manager.listBundles({});
              if (result && result.ok === false) throw new Error(errorText(result.error));
              const value = result && Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : result;
              setBundles(Array.isArray(value) ? value : []);
            } catch (err) {
              setBundles(null);
              setError(errorText(err));
            } finally {
              setLoading(false);
            }
          }, []);

          React.useEffect(() => {
            refresh();
          }, [refresh]);

          const conflicts = bundles ? findQqConflicts(bundles) : [];
          const names = conflicts.map((bundle) => bundle.name);
          const shareAvailable = canShareOneBot(conflicts);

          async function disableOldPlugins() {
            if (busy || !names.length) return;
            setBusy(true);
            setError('');
            setNotice('');
            let restart = false;
            try {
              const manager = ctx.remote && ctx.remote.pluginManager;
              if (!manager || typeof manager.setBundleEnabled !== 'function') {
                throw new Error('当前 DSH 不能在这里停用插件，请到 DSH 插件页手动停用');
              }
              for (const name of names) {
                const result = await manager.setBundleEnabled(name, false);
                if (result && result.ok === false) throw new Error(`${name}：${errorText(result.error)}`);
                const value = result && Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : result;
                if (value && value.application === 'failed') throw new Error(`${name}：${errorText(value.error)}`);
                if (value && value.application === 'restart-required') restart = true;
              }
              setConfirming(false);
              setNotice(restart
                ? `已停用 ${names.join('、')}。DSH 提示要重启后完全生效；重启后再打开控制台用同一个 QQ 号登录小鱼。`
                : `已停用 ${names.join('、')}。现在可以点上面的按钮打开控制台，用同一个 QQ 号登录小鱼。`);
              await refresh();
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }

          let conflictBox;
          if (bundles === null) {
            conflictBox = h('div', { style: styles.box },
              h('p', { style: styles.muted }, loading ? '正在检查已启用的 QQ 相关插件…' : '检查 QQ 插件失败。'),
              error && !loading ? h('p', { style: styles.error }, `检查失败：${error}`) : null,
              error && !loading ? h('p', { style: styles.muted }, '不影响打开控制台；如果 DSH 里还装了别的 QQ 插件，请在插件页手动确认停用后再选分工。') : null,
            );
          } else if (conflicts.length === 0) {
            conflictBox = h('div', { style: styles.box },
              h('p', { style: styles.ok }, '没有检测到其他已启用的 QQ 相关插件。'),
              h('p', { style: styles.muted }, '可以直接打开控制台，在「QQ 接入」里用机器人 QQ 号登录。'),
            );
          } else {
            conflictBox = h('div', { style: styles.box },
              h('p', { style: styles.warn }, '检测到已启用的 QQ 相关插件：'),
              h('div', { style: styles.list }, conflicts.map((bundle) => h('span', { key: bundle.name, style: styles.tag }, bundleLabel(bundle)))),
              h('p', { style: styles.muted }, '同一个 QQ 同时被两套机器人连接，轻则一条消息回两遍，重则互相顶号。小鱼必须接 QQ 才能用，所以先选一种分工：'),
              h('ol', { style: styles.options },
                h('li', { style: styles.option },
                  h('div', null, h('b', null, '① 让小鱼接管这个 QQ（推荐）')),
                  h('p', { style: styles.optionText }, '停用上面的 QQ 插件，然后用同一个 QQ 号在控制台登录小鱼。旧插件不会自动停用，只有你点下面的按钮才会动。'),
                  confirming
                    ? h('div', { style: styles.confirm },
                        h('p', { style: styles.optionText }, `确定停用 ${names.join('、')}？它们的配置和数据不会删除。`),
                        h('div', { style: styles.smallRow },
                          h('button', { type: 'button', style: styles.danger, disabled: busy, onClick: disableOldPlugins }, busy ? '正在停用…' : '确认停用'),
                          h('button', { type: 'button', style: styles.secondary, disabled: busy, onClick: () => setConfirming(false) }, '先不关'),
                        ),
                      )
                    : h('button', { type: 'button', style: styles.secondary, onClick: () => { setNotice(''); setConfirming(true); } }, `停用 ${names.join('、')}，让小鱼接管`),
                ),
                h('li', { style: styles.option },
                  h('div', null, h('b', null, '② 给小鱼另一个 QQ 号')),
                  h('p', { style: styles.optionText }, '旧插件不动；换一个 QQ 号给小鱼，在控制台「QQ 接入」里登录它。两个号都可以留在原来的群，但同一个群建议只让一个机器人回消息。'),
                ),
                shareAvailable
                  ? h('li', { style: styles.option },
                      h('div', null, h('b', null, '③ 共用现有 NapCat / OneBot（高级）')),
                      h('p', { style: styles.optionText }, '如果旧插件已经在跑 NapCat 并开了 OneBot 11 WebSocket，不要再启动第二个 NapCat；在控制台「QQ 接入 → QQ 协议」里填同一个 WebSocket 地址即可。只勾选你想让小鱼接入的群，避免两边重复回复。'),
                    )
                  : null,
              ),
            );
          }

          return h('div', { style: styles.wrap },
            h('div', { style: styles.eyebrow }, '小鱼机器人'),
            h('h2', { style: styles.title }, 'QQ 接入'),
            h('p', { style: styles.lead }, '小鱼机器人要靠 QQ 才能接收消息。先在下面打开控制台，在「QQ 接入」页完成 QQ 登录；可以用 NapCat（一键下载、扫码）或腾讯官方机器人，对应页面都有引导。'),
            h('p', { style: styles.muted }, '控制台默认地址 http://127.0.0.1:8730/console/，第一次打开时会要求设置管理员口令（保存在 XiaoyuBot 数据目录的 data/admin-token；也可能由 XIAOYU_BOT_ADMIN_TOKEN 指定初始口令）。如果改过端口，请直接访问控制台的实际地址。'),
            h('div', { style: styles.row },
              h('a', { href: CONSOLE_QQ_URL, target: '_blank', rel: 'noopener noreferrer', style: styles.primary }, '打开控制台 · QQ 接入'),
              h('button', { type: 'button', style: styles.secondary, disabled: loading, onClick: refresh }, loading ? '检查中…' : '重新检查 QQ 插件'),
            ),
            h('div', { style: styles.rule }),
            h('h3', { style: styles.heading }, 'DSH 里已有的 QQ 插件'),
            conflictBox,
            error && bundles !== null ? h('p', { style: styles.error }, `操作失败：${error}`) : null,
            notice ? h('p', { style: styles.notice }, notice) : null,
            h('p', { style: styles.muted }, '提示：这里只检查和提示，不会自动启用或停用其他插件；点「确认停用」后才停用上面列出的插件。'),
          );
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'xiaoyu-bot',
          order: 100,
          label: () => '小鱼机器人',
        }, Section));
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'xiaoyu-bot',
        }, ConsoleConnection));
      },
      __test: { findQqConflicts, canShareOneBot },
    };
  },
});
