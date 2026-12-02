(() => {
  let generation = 0;
  let session = null;
  const peers = new Set();
  const known = new Set();
  const incoming = new Map();
  const arrivals = [];
  const kicks = new Set();
  let out = [];
  let seq = 0;
  let after = 0;
  let activeUntil = 0;

  const endpoint = new URL('room.php', document.baseURI);
  const request = async (data, signal) => {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data), signal,
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), { permanent: response.status < 500 });
    return result;
  };
  const leave = (credentials) => {
    if (!credentials) return;
    fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ ...credentials, action: 'leave' }),
    }).catch(() => {});
  };
  const encode = bytes => btoa(String.fromCharCode(...bytes));
  const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

  const room = {
    state: 0, code: '', error: '',
    stop() {
      generation++;
      leave(session);
      session = null;
      peers.clear();
      known.clear();
      incoming.clear();
      arrivals.length = 0;
      kicks.clear();
      out = [];
      seq = after = activeUntil = 0;
      room.state = 0;
      room.code = room.error = '';
    },
    async start(code) {
      room.stop();
      const current = generation;
      try {
        const credentials = await request({ action: code ? 'join' : 'create', code }, AbortSignal.timeout(6000));
        if (current !== generation) { leave(credentials); return; }
        session = credentials;
        room.code = credentials.code;
        room.state = 1;
        if (credentials.id > 0) peers.add(0);
        await sync(current);
      } catch (error) {
        if (current !== generation) return;
        leave(session);
        session = null;
        room.error = error.permanent ? error.message : 'Online service unavailable. Try again.';
        room.state = -1;
      }
    },
    nextGuest() { return arrivals.shift() ?? 0; },
    peerState(id) {
      if (incoming.get(id)?.length || peers.has(id)) return 1;
      return room.state === 0 ? 0 : -1;
    },
    read(id) { return incoming.get(id)?.shift(); },
    send(id, bytes) {
      if (room.state !== 1 || bytes.length < 1 || bytes.length > 512 || !peers.has(id)) return;
      const type = bytes[0];
      if (type === 4 && bytes[2] >= 1 && bytes[2] <= 3) activeUntil = Date.now() + 1400;
      const old = type === 3 || type === 4 ? out.findIndex(([to, packet]) => to === id && packet[0] === type) : -1;
      if (old >= 0) {
        if (type === 3 && bytes.length === 9) bytes[8] |= out[old][1][8];
        out.splice(old, 1);
      }
      if (out.length < 96) out.push([id, bytes]);
    },
    disconnect(id) {
      if (session?.id === 0) kicks.add(id);
      peers.delete(id);
      incoming.delete(id);
    },
  };

  async function sync(current) {
    let failedAt = 0;
    let pending = null;
    while (current === generation && session) {
      const started = Date.now();
      pending ??= { ...session, action: 'sync', seq: ++seq, after,
        out: out.splice(0, 24).map(([id, bytes]) => [id, encode(bytes)]),
        kick: [...kicks].slice(0, 4) };
      for (const id of pending.kick) kicks.delete(id);
      try {
        const result = await request(pending, AbortSignal.timeout(4000));
        if (current !== generation) return;
        pending = null;
        failedAt = 0;
        peers.clear();
        if (session.id !== 0 && !result.closed) peers.add(0);
        if (session.id === 0) {
          for (const id of result.peers) {
            if (id === 0 || kicks.has(id)) continue;
            peers.add(id);
            if (!known.has(id)) { known.add(id); arrivals.push(id); }
          }
          for (const id of known) if (!peers.has(id)) known.delete(id);
        }
        for (const [index, from, payload] of result.in) {
          if (index <= after) continue;
          after = index;
          if (session.id === 0 && !peers.has(from)) continue;
          const bytes = decode(payload);
          if (bytes[0] === 4 && bytes[2] >= 1 && bytes[2] <= 3) activeUntil = Date.now() + 1400;
          if (!incoming.has(from)) incoming.set(from, []);
          const queue = incoming.get(from);
          if (queue.length < 96) queue.push(bytes);
        }
        if (result.closed) return;
      } catch (error) {
        if (error.permanent) throw error;
        failedAt ||= Date.now();
        if (Date.now() - failedAt > 8000) throw error;
      }
      const interval = failedAt ? 300 : Date.now() < activeUntil ? 75 : 320;
      await delay(Math.max(10, interval - (Date.now() - started)));
    }
  }

  window.BeachVolleyRoom = room;
  window.addEventListener('pagehide', () => room.stop());
})();
