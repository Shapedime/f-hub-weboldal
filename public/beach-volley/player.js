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
  if (typeof createUnityInstance !== 'function') { showError('A játék indítófájlja nem érhető el.'); return; }
  createUnityInstance(canvas, {
    dataUrl: 'Build/WebGL.data.unityweb',
    frameworkUrl: 'Build/WebGL.framework.js.unityweb',
    codeUrl: 'Build/WebGL.wasm.unityweb',
    streamingAssetsUrl: 'StreamingAssets',
    autoSyncPersistentDataPath: true,
    companyName: 'Shapedime', productName: 'Beach Volley', productVersion: '0.1.0',
    showBanner: (message, type) => { if (type === 'error') showError(message); },
  }, value => { progress.value = value; }).then(instance => {
    game = instance;
    loading.hidden = true;
    fullscreen.disabled = false;
    canvas.focus();
  }).catch(showError);
})();
