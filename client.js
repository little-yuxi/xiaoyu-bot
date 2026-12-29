window.__ModuleLoader__.load({
  id: 'xiaoyu-bot',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const CONSOLE_URL = 'http://127.0.0.1:8730/console/';
    const CONSOLE_QQ_URL = 'http://127.0.0.1:8730/console/#qq';
    const HOST_CHANNEL = '/xiaoyu-bot';
    const QQ_PLUGIN_RE = /(?:^|[^a-z])(?:qqbot|qq)(?:[^a-z]|$)|onebot|napcat|aurabot|qfish/i;
    const TABS = [
      { id: 'appearance', label: '外观' },
      { id: 'cardArt', label: '指令卡片背景' },
      { id: 'adminToken', label: '管理员口令' },
      { id: 'qq', label: 'QQ 接入' },
    ];

    const styles = {
      wrap: { color: 'var(--dsw-alias-label-primary, inherit)', maxWidth: '780px', padding: '4px 2px', fontSize: '14px', lineHeight: 1.75 },
      eyebrow: { color: 'var(--dsw-alias-label-secondary, inherit)', opacity: 0.8, fontSize: '12px', letterSpacing: '0.08em', fontWeight: 600 },
      title: { margin: '4px 0 6px', fontSize: '22px', fontWeight: 700 },
      lead: { margin: '0 0 4px' },
      muted: { margin: '4px 0', color: 'var(--dsw-alias-label-secondary, inherit)', opacity: 0.85, fontSize: '13px' },
      row: { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginTop: '14px' },
      smallRow: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginTop: '10px' },
      primary: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '8px 16px', borderRadius: '10px', border: '1px solid transparent', background: 'var(--dsw-alias-button-primary-fill, #4d92f5)', color: 'var(--dsw-alias-label-on-color, #fff)', textDecoration: 'none', fontSize: '14px', fontWeight: 600, cursor: 'pointer' },
      secondary: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '8px 14px', borderRadius: '10px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))', background: 'transparent', color: 'inherit', textDecoration: 'none', fontSize: '13px', cursor: 'pointer' },
      danger: { padding: '8px 14px', borderRadius: '10px', border: '1px solid var(--dsw-alias-state-error-primary, rgba(220,60,60,0.5))', background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.1))', color: 'var(--dsw-alias-label-error, inherit)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' },
      rule: { height: '1px', margin: '18px 0 14px', background: 'var(--dsw-alias-border-l2, rgba(128,128,128,0.25))' },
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
      tabs: { display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '18px 0 10px', borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))' },
      tab: { padding: '8px 12px', border: 'none', borderBottom: '2px solid transparent', background: 'transparent', color: 'var(--dsw-alias-label-secondary, inherit)', cursor: 'pointer', fontSize: '13px', fontWeight: 600 },
      tabActive: { padding: '8px 12px', border: 'none', borderBottom: '2px solid var(--dsw-alias-button-primary-fill, #4d92f5)', background: 'transparent', color: 'var(--dsw-alias-label-primary, inherit)', cursor: 'pointer', fontSize: '13px', fontWeight: 700 },
      tabPanel: { padding: '4px 0' },
      section: { margin: '10px 0 0' },
      formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px 16px', margin: '12px 0' },
      field: { display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 },
      fieldLabel: { color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: '12px', fontWeight: 600 },
      input: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))', background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.06))', color: 'inherit', font: 'inherit', fontSize: '13px' },
      colorRow: { display: 'flex', alignItems: 'center', gap: '6px' },
      colorInput: { width: '38px', height: '34px', flex: '0 0 auto', padding: '0', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))', borderRadius: '8px', background: 'transparent' },
      radioLabel: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '13px', cursor: 'pointer' },
      artGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '12px', margin: '12px 0' },
      artTile: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '8px', borderRadius: '12px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))', background: 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,0.05))' },
      artTileSelected: { borderColor: 'var(--dsw-alias-button-primary-fill, #4d92f5)', boxShadow: '0 0 0 1px var(--dsw-alias-button-primary-fill, #4d92f5)' },
      artTileDisabled: { opacity: 0.55 },
      artPick: { display: 'flex', flexDirection: 'column', gap: '6px', width: '100%', padding: '0', border: 'none', background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', font: 'inherit' },
      artImage: { display: 'block', width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: '8px', background: 'rgba(127,127,127,0.08)' },
      artImagePlaceholder: { display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', aspectRatio: '1 / 1', borderRadius: '8px', padding: '6px', boxSizing: 'border-box', textAlign: 'center', fontSize: '11px', color: 'var(--dsw-alias-label-secondary, inherit)', background: 'rgba(127,127,127,0.08)' },
      artName: { fontSize: '12px', fontWeight: 600, lineHeight: 1.4, wordBreak: 'break-all' },
      artToggle: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '12px', color: 'var(--dsw-alias-label-secondary, inherit)' },
      linkButton: { alignSelf: 'flex-start', padding: '0', border: 'none', background: 'transparent', color: 'var(--dsw-alias-label-secondary, inherit)', textDecoration: 'underline', fontSize: '12px', cursor: 'pointer' },
      confirmRow: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' },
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

    function parsePrefixes(value) {
      return String(value ?? '').split(/[,，\n]/).map((item) => item.trim()).filter(Boolean);
    }

    function hexColor(value) {
      const text = String(value ?? '').trim();
      return /^#[0-9a-fA-F]{6}$/.test(text) ? text : '#000000';
    }

    function appearanceFromHost(host) {
      const brand = (host && host.brand) || {};
      const theme = (host && host.theme) || {};
      const command = (host && host.command) || {};
      return {
        brandName: brand.name || '',
        brandEnglish: brand.englishName || '',
        tagline: brand.tagline || '',
        footer: brand.footer || '',
        accent: theme.accent || '#5b9bff',
        background: theme.background || '#f3f9ff',
        surface: theme.surface || '#ffffff',
        text: theme.text || '#1f2e52',
        radius: String(theme.radius ?? 24),
        prefixes: Array.isArray(command.prefixes) ? command.prefixes.join(', ') : '',
      };
    }

    function TextField({ label, value, onChange, type = 'text', disabled = false, placeholder, maxLength, autoComplete }) {
      return h('label', { style: styles.field },
        h('span', { style: styles.fieldLabel }, label),
        h('input', {
          type,
          value,
          onChange: (event) => onChange(event.target.value),
          disabled,
          placeholder,
          maxLength,
          autoComplete,
          style: styles.input,
        }),
      );
    }

    function ColorField({ label, value, onChange, disabled }) {
      return h('div', { style: styles.field },
        h('span', { style: styles.fieldLabel }, label),
        h('div', { style: styles.colorRow },
          h('input', {
            type: 'color',
            value: hexColor(value),
            disabled,
            'aria-label': `${label}颜色选择`,
            onChange: (event) => onChange(event.target.value),
            style: styles.colorInput,
          }),
          h('input', {
            type: 'text',
            value,
            disabled,
            maxLength: 7,
            spellCheck: false,
            onChange: (event) => onChange(event.target.value),
            style: { ...styles.input, flex: 1, minWidth: 0 },
          }),
        ),
      );
    }

    return {
      inject: ['connection', 'slots', 'remote'],
      apply(ctx) {
        async function callHost(endpoint, payload) {
          const rpc = ctx.connection && ctx.connection.rpc;
          if (!rpc || typeof rpc.call !== 'function') {
            throw new Error('当前 DSH 没有提供本机桥接接口，请升级 DSH 后再试');
          }
          const result = await rpc.call(HOST_CHANNEL, endpoint, payload ?? {}, undefined);
          if (!result) throw new Error('本机桥接没有返回结果，插件可能还在加载');
          if (result.ok === false) throw new Error(errorText(result.error));
          const value = Object.prototype.hasOwnProperty.call(result, 'value') ? result.value : result;
          if (value && value.ok === false) throw new Error(value.error || '小鱼机器人操作失败');
          if (!value || typeof value !== 'object') throw new Error('小鱼机器人返回了无法识别的结果');
          return value;
        }

        function AppearancePanel({ host, setHost }) {
          const [form, setForm] = React.useState(() => appearanceFromHost(host));
          const [busy, setBusy] = React.useState(false);
          const [error, setError] = React.useState('');
          const [notice, setNotice] = React.useState('');

          React.useEffect(() => {
            setForm(appearanceFromHost(host));
          }, [host]);

          function update(name, value) {
            setForm((current) => ({ ...current, [name]: value }));
          }

          async function save(event) {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            setError('');
            setNotice('');
            try {
              const data = await callHost('saveSettings', {
                brand: {
                  name: form.brandName,
                  englishName: form.brandEnglish,
                  tagline: form.tagline,
                  footer: form.footer,
                },
                theme: {
                  accent: form.accent,
                  background: form.background,
                  surface: form.surface,
                  text: form.text,
                  radius: Number(form.radius),
                },
                command: { prefixes: parsePrefixes(form.prefixes) },
              });
              if (!data.state) throw new Error('小鱼机器人没有返回更新后的设置');
              setHost(data.state);
              setNotice('已保存。控制台会使用新的外观。');
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }

          function resetTheme() {
            const defaults = (host.defaults && host.defaults.theme) || {};
            setForm((current) => ({
              ...current,
              accent: defaults.accent || '#5b9bff',
              background: defaults.background || '#f3f9ff',
              surface: defaults.surface || '#ffffff',
              text: defaults.text || '#1f2e52',
              radius: String(defaults.radius ?? 24),
            }));
            setNotice('已填入默认颜色，点击保存外观后生效。');
          }

          return h('form', { style: styles.section, onSubmit: save },
            h('div', { style: styles.formGrid },
              h(TextField, { label: '名称', value: form.brandName, onChange: (value) => update('brandName', value), maxLength: 32, disabled: busy }),
              h(TextField, { label: '英文名称', value: form.brandEnglish, onChange: (value) => update('brandEnglish', value), maxLength: 32, disabled: busy }),
              h(TextField, { label: '标语', value: form.tagline, onChange: (value) => update('tagline', value), maxLength: 120, disabled: busy, placeholder: '显示在控制台顶部' }),
              h(TextField, { label: '页脚文字', value: form.footer, onChange: (value) => update('footer', value), maxLength: 120, disabled: busy }),
            ),
            h('div', { style: styles.rule }),
            h('div', { style: styles.formGrid },
              h(ColorField, { label: '主色', value: form.accent, onChange: (value) => update('accent', value), disabled: busy }),
              h(ColorField, { label: '背景色', value: form.background, onChange: (value) => update('background', value), disabled: busy }),
              h(ColorField, { label: '卡片底色', value: form.surface, onChange: (value) => update('surface', value), disabled: busy }),
              h(ColorField, { label: '文字颜色', value: form.text, onChange: (value) => update('text', value), disabled: busy }),
              h('label', { style: styles.field },
                h('span', { style: styles.fieldLabel }, '圆角（8–32）'),
                h('input', {
                  type: 'number',
                  min: 8,
                  max: 32,
                  value: form.radius,
                  onChange: (event) => update('radius', event.target.value),
                  disabled: busy,
                  style: { ...styles.input, maxWidth: '110px' },
                }),
              ),
              h(TextField, { label: '指令前缀（逗号分隔）', value: form.prefixes, onChange: (value) => update('prefixes', value), disabled: busy, placeholder: '~, /, ！, !' }),
            ),
            error ? h('p', { style: styles.error }, error) : null,
            notice ? h('p', { style: styles.notice }, notice) : null,
            h('div', { style: styles.smallRow },
              h('button', { type: 'submit', style: styles.primary, disabled: busy }, busy ? '正在保存…' : '保存外观'),
              h('button', { type: 'button', style: styles.secondary, disabled: busy, onClick: resetTheme }, '恢复默认颜色'),
            ),
          );
        }

        function CardArtTile({ art, selected, disabled, busy, canToggle, confirming, onSelect, onToggle, onAskRemove, onCancelRemove, onRemove }) {
          const [image, setImage] = React.useState('');
          const [imageError, setImageError] = React.useState('');

          React.useEffect(() => {
            let alive = true;
            setImage('');
            setImageError('');
            callHost('cardArtImage', { id: art.id }).then((data) => {
              if (!alive) return;
              if (!data || !data.dataUrl) {
                setImageError('没有图片数据');
                return;
              }
              setImage(data.dataUrl);
            }).catch((err) => {
              if (alive) setImageError(errorText(err));
            });
            return () => { alive = false; };
          }, [art.id]);

          const tileStyle = {
            ...styles.artTile,
            ...(selected ? styles.artTileSelected : null),
            ...(disabled ? styles.artTileDisabled : null),
          };

          return h('div', { style: tileStyle },
            h('button', { type: 'button', style: styles.artPick, disabled: busy, title: '设为固定背景', onClick: onSelect },
              image
                ? h('img', { src: image, alt: art.label || art.name || '背景', style: styles.artImage })
                : h('div', { style: styles.artImagePlaceholder }, imageError ? `图片读取失败：${imageError}` : '正在加载图片…'),
              h('span', { style: styles.artName }, art.label || art.name || art.id),
            ),
            canToggle
              ? h('label', { style: styles.artToggle },
                  h('input', { type: 'checkbox', checked: !disabled, disabled: busy, onChange: (event) => onToggle(event.target.checked) }),
                  '参与随机选择',
                )
              : null,
            h('button', { type: 'button', style: styles.linkButton, disabled: busy, onClick: confirming ? onCancelRemove : onAskRemove }, confirming ? '取消' : '删除'),
            confirming
              ? h('div', { style: styles.confirmRow },
                  h('span', { style: styles.muted }, '确定删除这张背景？'),
                  h('button', { type: 'button', style: styles.danger, disabled: busy, onClick: onRemove }, busy ? '正在删除…' : '删除'),
                )
              : null,
          );
        }

        function CardArtPanel({ host, setHost }) {
          const [busy, setBusy] = React.useState(false);
          const [error, setError] = React.useState('');
          const [notice, setNotice] = React.useState('');
          const [confirmId, setConfirmId] = React.useState('');
          const [uploadKey, setUploadKey] = React.useState(0);
          const cardArt = host.cardArt || {};
          const mode = cardArt.mode || 'random';
          const selectedId = cardArt.selectedId || '';
          const disabledList = Array.isArray(cardArt.disabledBuiltin) ? cardArt.disabledBuiltin : [];
          const disabledSet = new Set(disabledList);
          const builtin = Array.isArray(cardArt.builtin) ? cardArt.builtin : [];
          const custom = Array.isArray(cardArt.custom) ? cardArt.custom : [];
          const deleted = Array.isArray(cardArt.deletedBuiltin) ? cardArt.deletedBuiltin : [];
          const maxCustom = Number(cardArt.maxCustomImages) || 100;
          const maxBytes = Number(cardArt.maxUploadBytes) || 8 * 1024 * 1024;
          const available = [...builtin.filter((art) => !disabledSet.has(art.name)), ...custom];

          async function runAction(action, message) {
            if (busy) return null;
            setBusy(true);
            setError('');
            setNotice('');
            try {
              const data = await action();
              if (data && data.state) setHost(data.state);
              if (message) setNotice(message);
              return data;
            } catch (err) {
              setError(errorText(err));
              return null;
            } finally {
              setBusy(false);
            }
          }

          function saveConfig(overrides, message) {
            return runAction(() => callHost('cardArtConfig', {
              mode,
              selectedId,
              disabledBuiltin: disabledList,
              ...overrides,
            }), message);
          }

          async function changeMode(nextMode) {
            if (busy || nextMode === mode) return;
            if (nextMode === 'fixed') {
              const chosen = available.find((art) => art.id === selectedId) || available[0];
              if (!chosen) {
                setError('还没有可用的背景图，先上传一张或恢复内置背景。');
                return;
              }
              await saveConfig({ mode: 'fixed', selectedId: chosen.id }, '已设为固定背景。');
              return;
            }
            await saveConfig({ mode: 'random' }, '已保存背景模式。');
          }

          async function chooseArt(art) {
            if (busy) return;
            const nextDisabled = disabledList.filter((name) => art.id !== `builtin:${name}`);
            await saveConfig({ mode: 'fixed', selectedId: art.id, disabledBuiltin: nextDisabled }, `已设为固定背景：${art.label || art.name || art.id}`);
          }

          async function toggleBuiltin(art, enabled) {
            if (busy || !art.name) return;
            const nextDisabled = enabled
              ? disabledList.filter((name) => name !== art.name)
              : Array.from(new Set([...disabledList, art.name]));
            const overrides = { disabledBuiltin: nextDisabled };
            if (!enabled && mode === 'fixed' && selectedId === art.id) {
              overrides.mode = 'random';
              overrides.selectedId = '';
            }
            await saveConfig(overrides, enabled ? '已允许这张背景参与随机选择。' : '已停用这张背景。');
          }

          async function removeArt(art) {
            setConfirmId('');
            await runAction(() => callHost('cardArtRemove', { id: art.id }), '已删除背景。');
          }

          function uploadFile(file) {
            if (!file || busy) return;
            if (!/^image\/(?:png|jpeg|webp)$/.test(file.type)) {
              setError('只支持 PNG、JPEG 或 WebP 背景图。');
              return;
            }
            if (file.size > maxBytes) {
              setError(`图片不能超过 ${Math.round(maxBytes / 1024 / 1024)} MB。`);
              return;
            }
            if (custom.length >= maxCustom) {
              setError('自定义背景数量已经达到上限。');
              return;
            }
            const reader = new FileReader();
            setBusy(true);
            setError('');
            setNotice('');
            reader.onerror = () => {
              setBusy(false);
              setError('读取图片失败。');
              setUploadKey((value) => value + 1);
            };
            reader.onload = async () => {
              try {
                const data = await callHost('cardArtUpload', { name: file.name, dataUrl: String(reader.result) });
                if (data.state) setHost(data.state);
                setNotice('背景已上传。点图片可设为固定背景，或保持随机选择。');
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
                setUploadKey((value) => value + 1);
              }
            };
            reader.readAsDataURL(file);
          }

          async function restoreBuiltin() {
            await runAction(() => callHost('cardArtRestore', {}), '已恢复内置背景。');
          }

          const canUpload = !busy && custom.length < maxCustom;

          return h('div', { style: styles.section },
            h('p', { style: styles.muted }, '选择「随机选择」会在启动时从所有启用背景中随机挑一张；选择「固定一张」会一直使用你点选的背景。'),
            h('div', { style: styles.smallRow },
              h('label', { style: styles.radioLabel },
                h('input', { type: 'radio', name: 'xiaoyu-card-art-mode', checked: mode === 'random', disabled: busy, onChange: () => changeMode('random') }),
                '随机选择',
              ),
              h('label', { style: styles.radioLabel },
                h('input', { type: 'radio', name: 'xiaoyu-card-art-mode', checked: mode === 'fixed', disabled: busy, onChange: () => changeMode('fixed') }),
                '固定一张',
              ),
            ),
            h('div', { style: styles.smallRow },
              h('label', { style: { ...styles.primary, opacity: canUpload ? 1 : 0.5, cursor: canUpload ? 'pointer' : 'not-allowed' } },
                '上传自定义背景',
                h('input', {
                  key: uploadKey,
                  type: 'file',
                  accept: 'image/png,image/jpeg,image/webp',
                  disabled: busy || custom.length >= maxCustom,
                  style: { display: 'none' },
                  onChange: (event) => {
                    const file = event.target.files && event.target.files[0];
                    if (file) uploadFile(file);
                  },
                }),
              ),
              deleted.length
                ? h('button', { type: 'button', style: styles.secondary, disabled: busy, onClick: restoreBuiltin }, `恢复已删除的内置背景（${deleted.length}）`)
                : null,
            ),
            h('p', { style: styles.muted }, `自定义背景 ${custom.length} / ${maxCustom}，单张不超过 ${Math.round(maxBytes / 1024 / 1024)} MB。`),
            error ? h('p', { style: styles.error }, error) : null,
            notice ? h('p', { style: styles.notice }, notice) : null,
            h('div', { style: styles.artGrid },
              ...builtin.map((art) => h(CardArtTile, {
                key: art.id,
                art,
                selected: mode === 'fixed' && art.id === selectedId,
                disabled: disabledSet.has(art.name),
                busy,
                canToggle: true,
                confirming: confirmId === art.id,
                onSelect: () => chooseArt(art),
                onToggle: (enabled) => toggleBuiltin(art, enabled),
                onAskRemove: () => setConfirmId(art.id),
                onCancelRemove: () => setConfirmId(''),
                onRemove: () => removeArt(art),
              })),
              ...custom.map((art) => h(CardArtTile, {
                key: art.id,
                art,
                selected: mode === 'fixed' && art.id === selectedId,
                disabled: false,
                busy,
                canToggle: false,
                confirming: confirmId === art.id,
                onSelect: () => chooseArt(art),
                onToggle: () => {},
                onAskRemove: () => setConfirmId(art.id),
                onCancelRemove: () => setConfirmId(''),
                onRemove: () => removeArt(art),
              })),
            ),
            h('div', { style: styles.rule }),
            h('p', { style: styles.muted }, '内置背景删除后可用上方按钮恢复；自定义背景删除后不可恢复。'),
          );
        }

        function AdminTokenPanel({ host, setHost }) {
          const source = (host.auth && host.auth.tokenSource) || 'setup';
          const isSetup = source === 'setup';
          const hints = {
            setup: '当前还没有设置管理员口令。设置后会写入小鱼机器人数据目录的 admin-token 文件。',
            file: '当前口令保存在小鱼机器人数据目录的 admin-token 文件中。',
            env: '当前口令来自环境变量 XIAOYU_BOT_ADMIN_TOKEN；在这里修改只对本次运行生效，重启后仍以环境变量为准。',
            explicit: '当前口令由启动参数或宿主传入；在这里修改可能不会在重启后保留。',
            config: '当前口令来自配置文件；修改后会写入 admin-token 文件，下次启动优先使用文件中的口令。',
            generated: '当前口令是自动生成的，可以在这里改成自己的口令。',
          };
          const [current, setCurrent] = React.useState('');
          const [next, setNext] = React.useState('');
          const [confirm, setConfirm] = React.useState('');
          const [busy, setBusy] = React.useState(false);
          const [error, setError] = React.useState('');
          const [notice, setNotice] = React.useState('');

          React.useEffect(() => {
            setCurrent('');
            setNext('');
            setConfirm('');
          }, [source]);

          async function submit(event) {
            event.preventDefault();
            if (busy) return;
            if (next.length < 8 || next.length > 256) {
              setError('新口令长度需为 8 到 256 个字符。');
              return;
            }
            if (next !== next.trim()) {
              setError('新口令不能以空格开头或结尾。');
              return;
            }
            if (next !== confirm) {
              setError('两次输入的新口令不一致。');
              return;
            }
            setBusy(true);
            setError('');
            setNotice('');
            try {
              const data = await callHost('setAdminToken', { currentToken: isSetup ? '' : current, newToken: next });
              if (!data.state) throw new Error('小鱼机器人没有返回更新后的设置');
              setHost(data.state);
              setCurrent('');
              setNext('');
              setConfirm('');
              setNotice('管理员口令已更新。其他已登录控制台的浏览器需要重新登录。');
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }

          return h('form', { style: styles.section, onSubmit: submit },
            h('p', { style: styles.muted }, hints[source] || hints.file),
            isSetup ? null : h(TextField, { label: '当前口令', type: 'password', value: current, onChange: setCurrent, disabled: busy, autoComplete: 'current-password' }),
            h(TextField, { label: '新口令（8–256 个字符）', type: 'password', value: next, onChange: setNext, disabled: busy, autoComplete: 'new-password' }),
            h(TextField, { label: '再输一次新口令', type: 'password', value: confirm, onChange: setConfirm, disabled: busy, autoComplete: 'new-password' }),
            error ? h('p', { style: styles.error }, error) : null,
            notice ? h('p', { style: styles.notice }, notice) : null,
            h('div', { style: styles.smallRow },
              h('button', { type: 'submit', style: styles.primary, disabled: busy }, busy ? '正在更新…' : (isSetup ? '设置管理员口令' : '更新管理员口令')),
            ),
            h('p', { style: styles.muted }, '口令保存在小鱼机器人数据目录的 admin-token 文件中（权限 600）。修改后，之前已登录控制台的会话会失效。'),
          );
        }

        function QqPanel() {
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

          return h('div', { style: styles.section },
            h('h3', { style: styles.heading }, 'QQ 接入'),
            h('p', { style: styles.lead }, '小鱼机器人要靠 QQ 才能接收消息。先在下面打开控制台，在「QQ 接入」页完成 QQ 登录；可以用 NapCat（一键下载、扫码）或腾讯官方机器人，对应页面都有引导。'),
            h('p', { style: styles.muted }, '控制台默认地址 http://127.0.0.1:8730/console/，第一次打开时会要求设置管理员口令（保存在小鱼机器人数据目录的 admin-token；也可能由 XIAOYU_BOT_ADMIN_TOKEN 指定初始口令）。如果改过端口，请直接访问控制台的实际地址。'),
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

        function Section() {
          const [host, setHost] = React.useState(null);
          const [loading, setLoading] = React.useState(true);
          const [error, setError] = React.useState('');
          const [tab, setTab] = React.useState('appearance');

          const loadHost = React.useCallback(async () => {
            setLoading(true);
            setError('');
            let lastError = '';
            try {
              for (let attempt = 0; attempt < 5; attempt += 1) {
                try {
                  const data = await callHost('state');
                  if (!data.state) throw new Error('小鱼机器人没有返回设置数据');
                  setHost(data.state);
                  setError('');
                  return;
                } catch (err) {
                  lastError = errorText(err);
                  if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 350));
                }
              }
              throw new Error(lastError || '读取失败');
            } catch (err) {
              setError(errorText(err));
            } finally {
              setLoading(false);
            }
          }, []);

          React.useEffect(() => {
            loadHost();
          }, [loadHost]);

          let body;
          if (tab === 'qq') {
            body = h(QqPanel);
          } else if (!host) {
            body = h('p', { style: styles.muted }, loading ? '正在读取控制台设置…' : '还没有从小鱼机器人读到设置。');
          } else if (tab === 'appearance') {
            body = h(AppearancePanel, { host, setHost });
          } else if (tab === 'cardArt') {
            body = h(CardArtPanel, { host, setHost });
          } else {
            body = h(AdminTokenPanel, { host, setHost });
          }

          const tabLabel = TABS.find((item) => item.id === tab);
          return h('div', { style: styles.wrap },
            h('div', { style: styles.eyebrow }, '小鱼机器人'),
            h('h2', { style: styles.title }, '设置'),
            h('p', { style: styles.lead }, '品牌外观、指令卡片背景、管理员口令和 QQ 接入都在这里管理；保存后会直接写入小鱼机器人的控制台配置。'),
            h('p', { style: styles.muted }, host ? `已连接小鱼机器人 v${host.version}。` : (loading ? '正在连接小鱼机器人…' : '尚未连上小鱼机器人的本机桥接。')),
            h('div', { style: styles.smallRow },
              h('button', { type: 'button', style: styles.secondary, disabled: loading, onClick: loadHost }, loading ? '刷新中…' : '刷新'),
              h('a', { href: CONSOLE_URL, target: '_blank', rel: 'noopener noreferrer', style: styles.secondary }, '打开控制台'),
            ),
            error ? h('p', { style: styles.error }, `设置读取失败：${error}`) : null,
            error ? h('p', { style: styles.muted }, '如果刚刚更新了插件，请把 DSH 完全重启后再打开本页。') : null,
            h('div', { style: styles.tabs, role: 'tablist' },
              TABS.map((item) => h('button', {
                key: item.id,
                type: 'button',
                role: 'tab',
                'aria-selected': tab === item.id,
                style: tab === item.id ? styles.tabActive : styles.tab,
                onClick: () => setTab(item.id),
              }, item.label)),
            ),
            h('div', { style: styles.tabPanel, role: 'tabpanel', 'aria-label': tabLabel ? tabLabel.label : '设置' }, body),
          );
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'xiaoyu-bot',
          order: 100,
          label: () => '小鱼机器人',
        }, Section));
      },
      __test: { findQqConflicts, canShareOneBot, parsePrefixes, appearanceFromHost },
    };
  },
});
