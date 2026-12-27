(() => {
  'use strict';

  const STORAGE_KEY = 'xiaoyubot.console.url.v1';
  const $ = (id) => document.getElementById(id);

  const form = $('setupForm');
  const input = $('serverUrl');
  const connectBtn = $('connectBtn');
  const scanBtn = $('scanBtn');
  const urlError = $('urlError');
  const helper = $('urlHint');
  const memoryNote = $('memoryNote');
  const scannerModal = $('scannerModal');
  const scannerTip = $('scannerTip');
  const scannerRetry = $('scannerRetry');
  const scannerClose = $('scannerClose');
  const qrBox = $('qrReader');
  const toastEl = $('toast');

  let navigating = false;
  let enterTimer = null;
  let toastTimer = null;
  let scannerOpen = false;
  let scannerSession = 0;
  let scanner = null;
  let scannerBusy = false;
  let lastInvalidQr = '';

  /**
   * Accept anything a human is likely to type or scan: bare hosts get http://,
   * root paths become /console/, trailing slashes and query/hash noise are dropped.
   */
  function normalizeServerUrl(value) {
    let text = String(value ?? '').trim();
    if (!text) return { error: '先填一下控制台地址' };
    if (text.length > 512) return { error: '地址太长啦，检查一下再试' };
    if (/\s/.test(text)) return { error: '地址里不能有空格，检查一下再试' };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `http://${text}`;

    let url;
    try {
      url = new URL(text);
    } catch {
      return { error: '这个地址格式不太对，检查一下再试' };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { error: '只支持 http:// 或 https:// 开头的地址' };
    }
    if (!url.hostname) return { error: '地址里缺少服务器地址（域名或 IP）' };
    if (url.username || url.password) return { error: '地址里不用带账号密码' };

    const host = url.hostname;
    const isIpv6 = /^\[[0-9a-f:]+\]$/i.test(host);
    const looksLikeHost = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) || host === 'localhost';
    if (!isIpv6 && !looksLikeHost) {
      return { error: '这里要填服务器的域名或 IP，比如 192.168.1.20:8730' };
    }

    url.search = '';
    url.hash = '';
    if (url.pathname === '' || url.pathname === '/') url.pathname = '/console/';
    else if (url.pathname === '/console') url.pathname = '/console/';

    return { url: url.href };
  }

  function showError(message) {
    urlError.textContent = message || '';
    const invalid = Boolean(message);
    input.classList.toggle('is-invalid', invalid);
    input.setAttribute('aria-invalid', invalid ? 'true' : 'false');
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
  }

  function readSavedUrl() {
    let raw = '';
    try {
      raw = localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
    if (!raw) return '';
    const normalized = normalizeServerUrl(raw);
    return normalized.url || '';
  }

  function saveUrl(url) {
    try {
      localStorage.setItem(STORAGE_KEY, url);
    } catch {
      // Storage can be unavailable in locked-down WebViews; the session still works.
    }
  }

  function setBusy(busy) {
    navigating = busy;
    connectBtn.disabled = busy;
    scanBtn.disabled = busy;
    input.disabled = busy;
    connectBtn.textContent = busy ? '正在进入…' : '进入控制台';
    if (!busy) {
      clearTimeout(enterTimer);
      enterTimer = null;
    }
  }

  function go(url) {
    if (navigating) return;
    setBusy(true);
    // If WebView cannot leave this page (blocked URL / unexpected response), let the user retry.
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => {
      if (document.visibilityState === 'visible') setBusy(false);
    }, 7000);
    window.location.assign(url);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (navigating) return;
    const result = normalizeServerUrl(input.value);
    if (result.error) {
      showError(result.error);
      input.focus();
      return;
    }
    showError('');
    input.value = result.url;
    saveUrl(result.url);
    memoryNote.hidden = true;
    go(result.url);
  });

  input.addEventListener('input', () => {
    if (urlError.textContent) showError('');
    memoryNote.hidden = true;
  });

  // Returning from the console (WebView back button): leave the saved address
  // in place so it can be edited, instead of bouncing straight back into the console.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      setBusy(false);
      showError('');
    }
  });

  function toastScanner(message, isError = false) {
    scannerTip.textContent = message;
    scannerTip.classList.toggle('is-error', isError);
  }

  async function stopScanner() {
    const instance = scanner;
    scanner = null;
    if (!instance) {
      if (qrBox) qrBox.replaceChildren();
      return;
    }
    try {
      await instance.stop();
    } catch {
      // Already stopped, never started, or the camera vanished.
    }
    try {
      instance.clear();
    } catch {
      // clear() is best effort; make sure leftovers do not stay in the DOM.
    }
    if (qrBox) qrBox.replaceChildren();
  }

  async function closeScanner({ focus = true } = {}) {
    scannerOpen = false;
    scannerSession += 1;
    await stopScanner();
    scannerModal.hidden = true;
    document.body.classList.remove('modal-open');
    scannerBusy = false;
    scannerRetry.hidden = true;
    toastScanner('正在打开相机…');
    if (focus) scanBtn.focus();
  }

  function scanConfiguration() {
    return {
      fps: 10,
      disableFlip: false,
      aspectRatio: 1.0,
      qrbox: (width, height) => {
        const size = Math.floor(Math.min(width, height) * 0.7);
        return { width: Math.max(140, size), height: Math.max(140, size) };
      },
    };
  }

  function handleScan(decodedText) {
    if (!scannerOpen || scannerBusy) return;
    const result = normalizeServerUrl(decodedText);
    if (result.error) {
      // The camera keeps producing frames; only update the hint once per distinct payload.
      if (decodedText !== lastInvalidQr) {
        lastInvalidQr = decodedText;
        toastScanner('这个二维码里不是服务器地址，换一个试试', true);
      }
      return;
    }
    scannerBusy = true;
    const chosen = result.url;
    toastScanner('识别成功，正在填入地址…');
    closeScanner({ focus: false }).then(() => {
      input.value = chosen;
      showError('');
      memoryNote.hidden = true;
      showToast('地址已填好，点「进入控制台」就行');
      connectBtn.focus();
    });
  }

  async function startScanner(session) {
    if (!window.Html5Qrcode) {
      scannerRetry.hidden = false;
      toastScanner('扫码组件没有加载出来，可以直接手动填地址', true);
      return;
    }
    const launch = async (constraints) => {
      const instance = new window.Html5Qrcode('qrReader', { verbose: false });
      scanner = instance;
      await instance.start(constraints, scanConfiguration(), handleScan, () => {});
      if (session !== scannerSession || !scannerOpen) {
        // The user closed the sheet while the camera was still warming up.
        await stopScanner();
        return false;
      }
      return true;
    };

    try {
      let ok = false;
      try {
        ok = await launch({ facingMode: 'environment' });
      } catch (rearError) {
        await stopScanner();
        const message = String(rearError?.message || rearError || '');
        if (/notallowed|permission|denied/i.test(message)) throw rearError;
        ok = await launch({ facingMode: 'user' });
      }
      if (ok && session === scannerSession) {
        scannerRetry.hidden = true;
        toastScanner('把二维码放进框里，识别后会自动填入地址');
      }
    } catch (error) {
      await stopScanner();
      const message = String(error?.message || error || '');
      const denied = /notallowed|permission|denied/i.test(message);
      toastScanner(
        denied
          ? '没有拿到相机权限，可以到系统设置里允许，或者直接手动填地址'
          : '相机没有打开，可以直接手动填地址',
        true,
      );
      scannerRetry.hidden = false;
    }
  }

  async function openScanner() {
    if (scannerOpen || navigating) return;
    scannerOpen = true;
    scannerBusy = false;
    lastInvalidQr = '';
    const session = ++scannerSession;
    scannerModal.hidden = false;
    document.body.classList.add('modal-open');
    scannerRetry.hidden = true;
    scannerTip.classList.remove('is-error');
    toastScanner('正在打开相机…');
    scannerClose.focus();
    await startScanner(session);
  }

  scanBtn.addEventListener('click', openScanner);
  scannerClose.addEventListener('click', () => closeScanner());
  scannerRetry.addEventListener('click', () => {
    scannerRetry.hidden = true;
    scannerTip.classList.remove('is-error');
    toastScanner('正在打开相机…');
    scannerSession += 1;
    startScanner(scannerSession);
  });
  scannerModal.addEventListener('click', (event) => {
    if (event.target === scannerModal) closeScanner();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && scannerOpen) closeScanner();
  });

  // First launch: if an address is saved, go straight in.
  // After pressing Back in the WebView, stay here so the address can be changed.
  const saved = readSavedUrl();
  if (saved) {
    input.value = saved;
    const navEntries = performance.getEntriesByType ? performance.getEntriesByType('navigation') : [];
    const navigationType = navEntries[0]?.type || 'navigate';
    let forceSetup = false;
    try {
      forceSetup = new URLSearchParams(window.location.search).has('setup');
    } catch {
      forceSetup = false;
    }
    if (navigationType === 'back_forward' || forceSetup) {
      memoryNote.hidden = false;
    } else {
      memoryNote.hidden = true;
      go(saved);
    }
  }
})();
