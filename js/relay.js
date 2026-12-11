// Relay: broadcasts captions from the host page to attendees' phones (viewer.html).
//   peer  - PeerJS (WebRTC). Free, no account, no server to set up. Uses the public PeerJS
//           signalling server; the captions travel peer-to-peer.
//   azure - Azure Web PubSub (Microsoft). Free tier available. The access key never leaves the
//           host PC: the host signs a short-lived, join-only token that is embedded in the QR link.
//   firebase - Firebase Realtime Database (Google, free Spark plan). Live only: the host overwrites
//           a single "latest line" slot, nothing accumulates, and the whole room is deleted when the
//           host stops, clears or closes the page (onDisconnect).

import { api } from './server.js?v=20261211a';

const PEER_PREFIX = 'lmt-thaiwah-';
// Optional: point to your own PeerServer, e.g. window.LMT_PEER_OPTS = { host: 'peer.example.com', port: 443, path: '/' }
// PeerJS cannot reach its signalling server (usually a company firewall)
const BLOCKED = ['network', 'server-error', 'socket-error', 'socket-closed'];
const BLOCKED_MSG = 'เครือข่ายนี้เชื่อมต่อ PeerJS ไม่ได้ (firewall บล็อก) ใช้ Azure Web PubSub หรือเปลี่ยนไปใช้ 4G/5G hotspot';
const peerOpts = () => ({ debug: 1, ...(window.LMT_PEER_OPTS || {}) });

/* ---------------- helpers ---------------- */

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlStr = (s) => b64url(new TextEncoder().encode(s));

async function signJwt(payload, secret) {
  const header = b64urlStr(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64urlStr(JSON.stringify(payload));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${body}`));
  return `${header}.${body}.${b64url(sig)}`;
}

export function parseConnectionString(cs) {
  const parts = Object.fromEntries((cs || '').split(';').filter(Boolean).map(p => {
    const i = p.indexOf('=');
    return [p.slice(0, i).trim().toLowerCase(), p.slice(i + 1).trim()];
  }));
  if (!parts.endpoint || !parts.accesskey) throw new Error('Connection string ไม่ถูกต้อง (ต้องมี Endpoint=...;AccessKey=...)');
  const endpoint = parts.endpoint.replace(/\/$/, '');
  return { endpoint, key: parts.accesskey, port: parts.port };
}

async function webPubSubUrl({ endpoint, key }, hub, roles, hours, sub) {
  const now = Math.floor(Date.now() / 1000);
  const aud = `${endpoint}/client/hubs/${hub}`;
  const token = await signJwt({ aud, iat: now, exp: now + hours * 3600, role: roles, sub }, key);
  return `${aud.replace(/^http/, 'ws')}?access_token=${encodeURIComponent(token)}`;
}

/* ---------------- HOST ---------------- */

/**
 * @param {'peer'|'azure'} kind
 * @param {{room:string, azureConn?:string, azureHub?:string}} cfg
 * @param {{onStatus:Function, onViewers:Function, getMeta:()=>object}} cb
 */
export async function createHostRelay(kind, cfg, cb) {
  if (kind === 'firebase') return firebaseHost(cfg, cb);
  return kind === 'azure' ? azureHost(cfg, cb) : peerHost(cfg, cb);
}

/* ---------------- Firebase Realtime Database ---------------- */

function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[data-src="${src}"]`)) return res();
    const s = document.createElement('script');
    s.src = src; s.dataset.src = src;
    s.onload = res; s.onerror = () => rej(new Error('โหลดไลบรารี Firebase ไม่สำเร็จ'));
    document.head.appendChild(s);
  });
}
async function loadFirebase(withAuth) {
  await loadScript('vendor/firebase-app-compat.js');
  await loadScript('vendor/firebase-database-compat.js');
  if (withAuth) await loadScript('vendor/firebase-auth-compat.js');
}

/** Accepts the firebaseConfig snippet copied from the Firebase console (JS object or JSON). */
export function parseFirebaseConfig(text) {
  const pick = (k) => ((text || '').match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`)) || [])[1];
  const conf = { apiKey: pick('apiKey'), authDomain: pick('authDomain'), databaseURL: pick('databaseURL'), projectId: pick('projectId') };
  if (!conf.apiKey || !conf.databaseURL) throw new Error('Firebase config ไม่ครบ ต้องมี apiKey และ databaseURL (สร้าง Realtime Database ก่อน แล้วคัดลอก config ใหม่)');
  if (!/^https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)\/?$/i.test(conf.databaseURL)) throw new Error('databaseURL ไม่ถูกต้อง');
  conf.databaseURL = conf.databaseURL.replace(/\/$/, '');
  return conf;
}

async function firebaseHost(cfg, cb) {
  const conf = parseFirebaseConfig(cfg.firebaseConfig);
  await loadFirebase(true);
  const fb = window.firebase;
  const app = fb.apps.find(a => a.name === 'lmt-host') || fb.initializeApp(conf, 'lmt-host');
  let uid;
  try { uid = (await app.auth().signInAnonymously()).user.uid; }
  catch (e) { throw new Error('Firebase: เปิด Anonymous sign-in ใน Authentication ก่อน (' + (e.code || e.message) + ')'); }
  const db = app.database();
  const room = cfg.room;
  const ref = db.ref('rooms/' + room);
  const TS = fb.database.ServerValue.TIMESTAMP;
  // Claim the room. onDisconnect deletes it when the connection drops (sleep, Wi-Fi blip),
  // so the room is claimed again every time the connection comes back.
  const claim = (fresh) => (fresh
    ? ref.set({ owner: uid, at: TS, meta: cb.getMeta() })
    : ref.update({ owner: uid, at: TS, meta: cb.getMeta() }))
    .then(() => ref.onDisconnect().remove());
  try {
    await claim(true);
  } catch (e) {
    throw new Error(/permission/i.test(e.message)
      ? 'รหัสห้องนี้ถูกใช้อยู่ หรือยังไม่ได้ตั้ง Rules ของ Realtime Database (ดู docs/FIREBASE_SETUP.md)'
      : 'Firebase: ' + e.message);
  }
  let closed = false, first = true;
  const conn = db.ref('.info/connected');
  conn.on('value', s => {
    if (!s.val()) { if (!first) cb.onStatus('Firebase หลุดการเชื่อมต่อ กำลังเชื่อมใหม่...', 'warn'); return; }
    const reclaim = first ? Promise.resolve() : claim(false);
    first = false;
    reclaim.then(() => !closed && cb.onStatus('เชื่อมต่อ Firebase แล้ว (Ready for viewers)', 'ok'))
      .catch(e => cb.onStatus('Firebase: ' + e.message, 'error'));
  });
  // If a write is refused (room vanished), claim again once and retry.
  let reclaiming = null;
  const write = (fn) => fn().catch(e => {
    if (closed || !/permission/i.test(e.message)) return;
    reclaiming = reclaiming || claim(false).finally(() => { reclaiming = null; });
    return reclaiming.then(fn).catch(() => {});
  });

  const purge = () => Promise.all([ref.child('final').remove(), ref.child('live').remove()]).catch(() => {});
  return {
    kind: 'firebase',
    viewerUrl(base) { return `${base}?relay=firebase&room=${encodeURIComponent(room)}&db=${encodeURIComponent(conf.databaseURL)}`; },
    send(msg) {
      if (msg.t === 'seg') write(() => ref.child(msg.seg.final ? 'final' : 'live').set({ ...msg.seg, at: TS }));
      else if (msg.t === 'meta') write(() => ref.child('meta').set(msg));
      else if (msg.t === 'clear') { purge(); write(() => ref.child('ctl').set({ t: 'clear', at: TS })); }
    },
    purge,
    close() { closed = true; conn.off(); ref.onDisconnect().cancel(); ref.remove().catch(() => {}); },
  };
}

function firebaseViewer(room, dbURL, cb) {
  if (!dbURL || !/^https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)$/i.test(dbURL)) throw new Error('ลิงก์ไม่ถูกต้อง: ไม่มี db');
  let closed = false, app = null, ref = null, conn = null;
  (async () => {
    try { await loadFirebase(false); } catch (e) { cb.onStatus(e.message, 'error'); return; }
    if (closed) return;
    const fb = window.firebase;
    app = fb.initializeApp({ databaseURL: dbURL }, 'lmt-viewer');
    const db = app.database();
    ref = db.ref('rooms/' + room);
    conn = db.ref('.info/connected');
    conn.on('value', s => { if (!s.val()) cb.onStatus('กำลังเชื่อมต่อ... (Connecting)', 'warn'); });
    ref.child('owner').on('value',
      s => s.exists() ? cb.onStatus('เชื่อมต่อแล้ว (Live)', 'ok') : cb.onStatus('รอผู้จัดประชุมเริ่มการแปล... (Waiting for host)', 'warn'),
      e => cb.onStatus('Firebase: ' + e.message, 'error'));
    ref.child('meta').on('value', s => s.val() && cb.onMessage(s.val()));
    // Live only: skip whatever was already there when we joined, show only new lines.
    const fresh = (child, fn) => { let first = true; ref.child(child).on('value', s => { if (first) { first = false; return; } const v = s.val(); if (v) fn(v); }); };
    fresh('final', v => cb.onMessage({ t: 'seg', seg: v }));
    fresh('ctl', v => v.t === 'clear' && cb.onMessage({ t: 'clear' }));
    ref.child('live').on('value', s => { const v = s.val(); if (v) cb.onMessage({ t: 'seg', seg: v }); });
  })();
  return { close() { closed = true; try { ref && ref.off(); conn && conn.off(); app && app.delete(); } catch {} } };
}

function peerHost(cfg, cb) {
  if (!window.Peer) throw new Error('PeerJS โหลดไม่สำเร็จ');
  const conns = new Set();
  let closed = false;
  const peer = new window.Peer(PEER_PREFIX + cfg.room, peerOpts());
  const count = () => cb.onViewers(conns.size);

  peer.on('open', () => cb.onStatus('พร้อมให้ผู้เข้าประชุมเชื่อมต่อ (Ready for viewers)', 'ok'));
  peer.on('connection', (conn) => {
    conn.on('open', () => {
      conns.add(conn); count();
      conn.send(cb.getMeta()); // live only: no history is sent
    });
    conn.on('close', () => { conns.delete(conn); count(); });
    conn.on('error', () => { conns.delete(conn); count(); });
  });
  peer.on('disconnected', () => { if (!closed) setTimeout(() => { try { peer.reconnect(); } catch {} }, 2000); });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') cb.onStatus('รหัสห้องนี้ถูกใช้อยู่ กด "New room" เพื่อสร้างห้องใหม่ (Room code in use)', 'error');
    else if (BLOCKED.includes(err.type)) cb.onStatus(BLOCKED_MSG, 'error');
    else cb.onStatus(`Relay error: ${err.type || err.message}`, 'warn');
  });

  return {
    kind: 'peer',
    viewerUrl(base) { return `${base}?relay=peer&room=${encodeURIComponent(cfg.room)}`; },
    send(msg) { for (const c of conns) if (c.open) { try { c.send(msg); } catch {} } },
    close() { closed = true; conns.forEach(c => { try { c.close(); } catch {} }); peer.destroy(); },
  };
}

async function azureHost(cfg, cb) {
  const room = cfg.room;
  const ctl = `${room}-ctl`;
  let getUrl, viewerQuery;
  if (cfg.server) {
    // Company server signs the tokens; the Access Key never reaches the browser.
    getUrl = async () => (await api(`pubsub?role=host&room=${encodeURIComponent(room)}`, { pin: cfg.pin })).url;
    viewerQuery = `relay=azure&room=${encodeURIComponent(room)}&srv=1`;
    await getUrl(); // fail fast on a wrong PIN / missing config
  } else {
    const conn = parseConnectionString(cfg.azureConn);
    const hub = (cfg.azureHub || 'livetranslate').replace(/[^A-Za-z0-9_]/g, '');
    const viewerWs = await webPubSubUrl(conn, hub,
      [`webpubsub.joinLeaveGroup.${room}`, `webpubsub.sendToGroup.${ctl}`], 12, 'viewer');
    getUrl = () => webPubSubUrl(conn, hub,
      [`webpubsub.sendToGroup.${room}`, `webpubsub.joinLeaveGroup.${ctl}`], 12, 'host');
    viewerQuery = `relay=azure&room=${encodeURIComponent(room)}&ws=${encodeURIComponent(viewerWs)}`;
  }

  let ws = null, closed = false, ackId = 1, retry = 1000, hellos = 0;

  const connect = async () => {
    let url;
    try { url = await getUrl(); }
    catch (e) {
      cb.onStatus('Web PubSub: ' + e.message, 'error');
      if (!closed) { setTimeout(connect, retry); retry = Math.min(retry * 2, 15000); }
      return;
    }
    ws = new WebSocket(url, 'json.webpubsub.azure.v1');
    ws.onopen = () => {
      retry = 1000;
      ws.send(JSON.stringify({ type: 'joinGroup', group: ctl, ackId: ackId++ }));
      cb.onStatus('เชื่อมต่อ Azure Web PubSub แล้ว (Ready for viewers)', 'ok');
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'message' && m.group === ctl && m.data && m.data.t === 'hello') {
        hellos++; cb.onViewers(hellos, true);
        out(cb.getMeta()); // live only: no history is sent
      }
      if (m.type === 'ack' && m.success === false && m.error) cb.onStatus(`Web PubSub: ${m.error.name} ${m.error.message || ''}`, 'warn');
    };
    ws.onclose = () => {
      if (closed) return;
      cb.onStatus('Web PubSub หลุดการเชื่อมต่อ กำลังเชื่อมใหม่...', 'warn');
      setTimeout(connect, retry); retry = Math.min(retry * 2, 15000);
    };
    ws.onerror = () => {};
  };
  const out = (data) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'sendToGroup', group: room, dataType: 'json', data, noEcho: true }));
  };
  await connect();

  return {
    kind: 'azure',
    viewerUrl(base) { return `${base}?${viewerQuery}`; },
    send: out,
    close() { closed = true; try { ws && ws.close(); } catch {} },
  };
}

/* ---------------- VIEWER ---------------- */

/**
 * @param {URLSearchParams} q
 * @param {{onMessage:Function, onStatus:Function}} cb
 */
export function createViewerRelay(q, cb) {
  const kind = q.get('relay') || 'peer';
  const room = q.get('room');
  if (!room) throw new Error('ลิงก์ไม่ถูกต้อง: ไม่มีรหัสห้อง (missing room)');
  if (kind === 'firebase') return firebaseViewer(room, q.get('db'), cb);
  if (kind !== 'azure') return peerViewer(room, cb);
  const ws = q.get('ws');
  const getUrl = q.get('srv')
    ? async () => (await api(`pubsub?role=viewer&room=${encodeURIComponent(room)}`)).url
    : async () => ws;
  if (!q.get('srv') && !ws) throw new Error('ลิงก์ไม่ถูกต้อง: ไม่มี ws');
  return azureViewer(room, getUrl, cb, !!q.get('srv'));
}

function peerViewer(room, cb) {
  if (!window.Peer) throw new Error('PeerJS โหลดไม่สำเร็จ');
  let closed = false, conn = null, timer = null;
  const peer = new window.Peer(peerOpts());
  const schedule = () => { clearTimeout(timer); if (!closed) timer = setTimeout(connect, 3000); };
  const connect = () => {
    if (closed || peer.destroyed) return;
    if (peer.disconnected) { try { peer.reconnect(); } catch {} }
    cb.onStatus('กำลังเชื่อมต่อ... (Connecting)', 'warn');
    conn = peer.connect(PEER_PREFIX + room, { reliable: true });
    conn.on('open', () => cb.onStatus('เชื่อมต่อแล้ว (Live)', 'ok'));
    conn.on('data', (d) => cb.onMessage(d));
    conn.on('close', () => { cb.onStatus('การเชื่อมต่อหลุด กำลังเชื่อมใหม่...', 'warn'); schedule(); });
    conn.on('error', schedule);
  };
  peer.on('open', connect);
  peer.on('error', (err) => {
    if (err.type === 'peer-unavailable') cb.onStatus('รอผู้จัดประชุมเริ่มการแปล... (Waiting for host)', 'warn');
    else if (BLOCKED.includes(err.type)) cb.onStatus('เครือข่ายนี้เชื่อมต่อไม่ได้ ลองปิด Wi-Fi แล้วใช้ 4G/5G (This network blocks the connection. Try mobile data.)', 'error');
    else cb.onStatus(`Connection error: ${err.type}`, 'warn');
    schedule();
  });
  return { close() { closed = true; peer.destroy(); } };
}

function azureViewer(room, getUrl, cb, refreshable) {
  let ws = null, closed = false, retry = 1000, ackId = 1;
  const connect = async () => {
    cb.onStatus('กำลังเชื่อมต่อ... (Connecting)', 'warn');
    let wsUrl;
    try { wsUrl = await getUrl(); }
    catch (e) { cb.onStatus(e.message, 'warn'); setTimeout(connect, retry); retry = Math.min(retry * 2, 15000); return; }
    ws = new WebSocket(wsUrl, 'json.webpubsub.azure.v1');
    ws.onopen = () => {
      retry = 1000;
      ws.send(JSON.stringify({ type: 'joinGroup', group: room, ackId: ackId++ }));
      ws.send(JSON.stringify({ type: 'sendToGroup', group: `${room}-ctl`, dataType: 'json', data: { t: 'hello' }, noEcho: true }));
      cb.onStatus('เชื่อมต่อแล้ว (Live)', 'ok');
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'message' && m.data) cb.onMessage(m.data);
    };
    ws.onclose = (ev) => {
      if (closed) return;
      if (!refreshable && (ev.code === 1008 || ev.code === 4401)) { cb.onStatus('ลิงก์หมดอายุ กรุณาสแกน QR ใหม่ (Link expired)', 'error'); return; }
      cb.onStatus('การเชื่อมต่อหลุด กำลังเชื่อมใหม่...', 'warn');
      setTimeout(connect, retry); retry = Math.min(retry * 2, 15000);
    };
  };
  connect();
  return { close() { closed = true; try { ws && ws.close(); } catch {} } };
}
