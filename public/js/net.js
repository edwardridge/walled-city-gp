// Online play: talks to the race room on the Worker that served this page.
// Keeps a shared clock with the server so every phone starts the race at the same moment.
let ws = null, offset = 0, bestRtt = 1e9, handlers = {}, pingTimer = null, wantOpen = false, hello = null;

// The online room only exists when the game is served by its Cloudflare Worker (not inside Claude).
export async function available() {
  try {
    const r = await fetch('api/hello', { cache: 'no-store' });
    if (!r.ok) return false;
    const j = await r.json();
    return !!(j && j.online);
  } catch (e) { return false; }
}

export const serverNow = () => Date.now() + offset;
export const isOpen = () => !!ws && ws.readyState === 1;

export function connect(me, on) {
  handlers = on; hello = me; wantOpen = true;
  open();
}
function open() {
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + location.pathname.replace(/[^/]*$/, '') + 'ws';
  try { ws = new WebSocket(url); } catch (e) { handlers.status?.('offline'); return; }
  handlers.status?.('connecting');
  ws.onopen = () => {
    bestRtt = 1e9;
    send({ t: 'hello', ...hello });
    for (let k = 0; k < 5; k++) setTimeout(ping, k * 150);
    clearInterval(pingTimer); pingTimer = setInterval(ping, 3000);
    handlers.status?.('online');
  };
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.t === 'pong') {
      const now = Date.now(), rtt = now - m.c;
      if (rtt < bestRtt * 1.5) { bestRtt = Math.min(bestRtt, rtt); offset = m.s + rtt / 2 - now; }
      return;
    }
    if (m.t === 'welcome' && m.s) offset = m.s - Date.now();
    handlers[m.t]?.(m);
  };
  ws.onclose = () => {
    clearInterval(pingTimer);
    handlers.status?.('offline');
    if (wantOpen) setTimeout(() => { if (wantOpen) open(); }, 1500);   // try again if the signal dropped
  };
}
function ping() { send({ t: 'ping', c: Date.now() }); }

export function send(m) { if (isOpen()) ws.send(JSON.stringify(m)); }
export function updateMe(me) { hello = { ...hello, ...me }; send({ t: 'me', ...me }); }
export function disconnect() { wantOpen = false; clearInterval(pingTimer); try { ws && ws.close(); } catch (e) { } ws = null; }
