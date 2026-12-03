(() => {
  const canvas = document.getElementById('unity-canvas');
  const loading = document.getElementById('loading');
  const progress = document.getElementById('progress');
  const fullscreen = document.getElementById('fullscreen');
  const error = document.getElementById('error');
  const pointerHint = document.getElementById('pointer-hint');
  document.addEventListener('pointerlockchange', () => {
    pointerHint.hidden = document.pointerLockElement !== canvas;
  });
  const lockPointer = canvas.requestPointerLock?.bind(canvas);
  if (lockPointer) canvas.requestPointerLock = (...args) => {
    try { return lockPointer(...args)?.catch(() => {}); }
    catch { return undefined; }
  };
  let game;
  let leaving = false;
  const showError = message => {
    loading.hidden = false;
    error.hidden = false;
    error.textContent = 'Nem sikerült betölteni: ' + message;
  };
  window.beachVolleyExit = async () => {
    if (leaving) return;
    leaving = true;
    window.BeachVolleyRoom.stop();
    if (document.pointerLockElement) document.exitPointerLock();
    try {
      if (game) await Promise.race([game.Quit(), new Promise(resolve => setTimeout(resolve, 750))]);
    } finally { location.assign(document.getElementById('back').href); }
  };
  document.getElementById('back').addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.beachVolleyExit();
  });
  fullscreen.addEventListener('click', () => {
    document.getElementById('stage').requestFullscreen?.().catch(() => game?.SetFullscreen(1));
    canvas.focus();
  });
  canvas.addEventListener('pointerdown', () => canvas.focus());

  async function start() {
    const page = new URL('.', document.URL);
    const response = await fetch(new URL('unity-build.json', page), { cache: 'no-cache' });
    if (!response.ok) throw new Error('A játék buildje nem érhető el.');
    const build = await response.json();
    if (leaving) return;

    // Unity uses progressive asset URLs as paths in its virtual filesystem.
    // Keep these paths identical to the generated index and version only their HTTP base.
    const folder = build.primary ? 'unity-build.php/' : '_unity/';
    const base = document.createElement('base');
    base.href = new URL(`${folder}${build.revision}/`, page).href;
    for (const link of document.querySelectorAll('a[href]')) link.href = new URL(link.getAttribute('href'), page).href;
    document.head.prepend(base);
    await new Promise((resolve, reject) => {
      const loader = document.createElement('script');
      loader.src = new URL(build.loader, base.href).href;
      loader.onload = resolve;
      loader.onerror = () => reject(new Error('A játék indítófájlja nem érhető el.'));
      document.head.append(loader);
    });
    if (leaving) return;

    const buildUrls = new Set(build.files.map(file => new URL(file, base.href).href));
    const dataConfig = build.primary
      ? { primaryDataUrls: build.primary, secondaryDataUrls: build.secondary }
      : { dataUrl: build.data };
    game = await createUnityInstance(canvas, {
      ...dataConfig,
      frameworkUrl: build.framework,
      codeUrl: build.code,
      streamingAssetsUrl: new URL('StreamingAssets', base.href).href,
      fullscreenElementID: 'stage',
      autoSyncPersistentDataPath: true,
      companyName: 'Shapedime', productName: 'Beach Volley', productVersion: '0.1.0',
      cacheControl: url => buildUrls.has(new URL(url, base.href).href) ? 'immutable' : 'no-store',
      showBanner: (message, type) => { if (type === 'error') showError(message); },
    }, value => { progress.value = value; });
    loading.hidden = true;
    fullscreen.disabled = false;
    canvas.focus();
  }
  start().catch(showError);
})();
