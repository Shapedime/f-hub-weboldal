(() => {
  const status = document.getElementById('volley-rewards');
  const login = document.getElementById('volley-login');
  const endpoint = new URL('../api/index.php', document.URL);
  const format = new Intl.NumberFormat('hu-HU');
  const dime = amount => format.format(amount) + ' ◆';
  let running = false;
  let previous;

  async function request(action, body = {}) {
    const url = new URL(endpoint);
    url.searchParams.set('a', 'volley.' + action);
    const response = await fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-SV': '1' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('A Dime-jutalmak most nem érhetők el.');
    return response.json();
  }

  // The Unity build mounts its persistent filesystem as the /idbfs IndexedDB database.
  function readStory() {
    if (!window.indexedDB) return Promise.resolve(0);
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('/idbfs');
      open.onupgradeneeded = () => open.transaction.abort();
      open.onerror = () => resolve(0);
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains('FILE_DATA')) { db.close(); resolve(0); return; }
        const tx = db.transaction('FILE_DATA');
        const store = tx.objectStore('FILE_DATA');
        const keys = store.openKeyCursor();
        let latest = -1;
        let completed = 0;
        keys.onsuccess = () => {
          const cursor = keys.result;
          if (!cursor) return;
          if (typeof cursor.key === 'string' && /^\/idbfs\/[^/]+\/story\.json$/.test(cursor.key)) {
            const read = store.get(cursor.key);
            read.onsuccess = () => {
              const file = read.result;
              if (!file?.contents) return;
              const timestamp = new Date(file.timestamp).getTime() || 0;
              if (timestamp < latest) return;
              try {
                const save = JSON.parse(new TextDecoder().decode(file.contents));
                if (!Number.isInteger(save.chapter) || save.chapter < 1 || save.chapter > 6) return;
                latest = timestamp;
                completed = save.chapter - 1;
              } catch { /* Wait for the next valid autosave. */ }
            };
          }
          cursor.continue();
        };
        tx.oncomplete = () => { db.close(); resolve(completed); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }

  async function refresh() {
    if (running) return;
    running = true;
    try {
      const { rules, progress } = await request('status');
      login.hidden = Boolean(progress);
      if (!progress) {
        status.textContent = dime(rules.chapters.reduce((sum, amount) => sum + amount, 0)) +
          ' a teljes sztoriért · ' + dime(rules.onlineWin) + ' online győzelmenként';
        previous = undefined;
        return;
      }

      const completed = await readStory().catch(() => 0);
      const claim = completed > progress.claimed ? await request('story', { completed }) : null;
      const current = claim?.progress ?? progress;
      const onlineReward = previous ? Math.max(0, current.onlineToday - previous.onlineToday) : 0;
      const earned = (claim?.reward ?? 0) + onlineReward;
      const message = 'Egyenleg ' + dime(current.balance) + ' · Sztori ' + current.claimed + '/' + rules.chapters.length +
        ' · Ma online ' + dime(current.onlineToday) + ' / ' + dime(rules.onlineDaily);
      const caption = (earned ? '+' + dime(earned) + ' jóváírva · ' : '') + message;
      if (status.textContent !== caption) status.textContent = caption;
      previous = current;
    } catch (error) {
      status.textContent = error.message || 'A Dime-jutalmak most nem érhetők el.';
    } finally { running = false; }
  }

  refresh();
  setInterval(refresh, 8000);
  window.addEventListener('focus', refresh);
})();
