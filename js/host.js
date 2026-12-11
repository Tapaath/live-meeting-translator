// Host console: listens with the browser's speech recognition (Chrome / Edge), translates,
// shows captions on screen and optionally relays them live to phones.
//
// LIVE ONLY, NOTHING IS RECORDED
// - No transcript export, no history sent to late joiners, nothing written to storage.
// - Only the few lines currently on screen are held in memory and they are discarded as new
//   lines arrive, when "ล้างหน้าจอ" is pressed, or when the page is closed.
// - localStorage keeps display/settings preferences only, never meeting content.
import { LANGS, byCode } from './langs.js?v=20261211b';
import { translateAll, prepareLocal, localSupported, localReady } from './translator.js?v=20261211b';
import { WebSpeechEngine, webSpeechSupported } from './engine-webspeech.js?v=20261211b';
import { createHostRelay } from './relay.js?v=20261211b';
import { DemoEngine } from './engine-demo.js?v=20261211b';
import { detectServer } from './server.js?v=20261211b';

const DEMO = new URLSearchParams(location.search).has('demo');

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const STORE = 'lmt.settings.v1';
const MAX_KEEP = 14; // segments held in memory (enough for the largest "lines" setting)

/* ------------------------------------------------------------------ settings */
const DEFAULTS = {
  speakLang: 'th',
  translator: 'local',
  trKey: '',
  trRegion: 'southeastasia',
  interimTr: true,
  targets: LANGS.map(l => l.code),
  display: ['th', 'en'],
  showSrcTag: true,
  fontSize: 34,
  lines: 3,
  layout: 'auto',
  theme: 'dark',
  relay: 'firebase',
  azureConn: '',
  azureHub: 'livetranslate',
  firebaseConfig: '',
  room: '',
  relayInterim: true,
  hostPin: '',
  cfgVersion: 4,
};

const newRoom = () => Array.from(crypto.getRandomValues(new Uint8Array(6)))
  .map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

const FIRST_RUN = !localStorage.getItem(STORE);
let SERVER = null; // company server capabilities (Azure Static Web Apps /api)
const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
// Keep only known keys (drops settings of removed features, e.g. Azure Speech keys)
let S = { ...DEFAULTS };
for (const k of Object.keys(DEFAULTS)) if (k in saved) S[k] = saved[k];
if (saved.freeLang && !('speakLang' in saved)) S.speakLang = saved.freeLang;
// v2: live, sentence-by-sentence captions need translation while speaking
if ((saved.cfgVersion || 0) < 2) { S.interimTr = true; S.relayInterim = true; }
// v3: the company Firebase project is built in, so phones work on every device out of the box
if ((saved.cfgVersion || 0) < 3 && S.relay === 'off') S.relay = 'firebase';
// v4: the on-device translator (with Google as fallback) is faster and has no rate limit
if ((saved.cfgVersion || 0) < 4 && S.translator === 'google') S.translator = 'local';
S.cfgVersion = 4;

// Company default Firebase web config (js/firebase-config.js). A web config is public by design;
// access is controlled by the Realtime Database rules and the API key's website restriction.
let FB_DEFAULT = '';
const fbDefaultReady = import('./firebase-config.js?v=20261211b')
  .then(m => { FB_DEFAULT = m.DEFAULT_FIREBASE_CONFIG ? JSON.stringify(m.DEFAULT_FIREBASE_CONFIG) : ''; })
  .catch(() => {});
const fbConfig = () => S.firebaseConfig.trim() || FB_DEFAULT;
if (!S.room) S.room = newRoom();
const save = () => localStorage.setItem(STORE, JSON.stringify(S));
save();

/* ------------------------------------------------------------------ state (memory only) */
const segs = [];            // the last few segments, for display only
const segMap = new Map();   // id -> segment
let engine = null;
let relay = null;
let running = false;
let wakeLock = null;
let viewerCount = 0;
let relayError = '';

/* ------------------------------------------------------------------ UI: settings form */
function buildLangRows() {
  $('#langRows').innerHTML = LANGS.map(l => `
    <tr>
      <td><b>${l.flag}</b> ${l.native} <small class="muted">${l.name}</small></td>
      <td><input type="checkbox" data-target="${l.code}" ${S.targets.includes(l.code) ? 'checked' : ''}></td>
      <td><input type="checkbox" data-display="${l.code}" ${S.display.includes(l.code) ? 'checked' : ''}></td>
    </tr>`).join('');
  $$('[data-target]').forEach(cb => cb.onchange = () => {
    const c = cb.dataset.target;
    S.targets = LANGS.map(l => l.code).filter(x => x === c ? cb.checked : S.targets.includes(x));
    if (!cb.checked) { S.display = S.display.filter(x => x !== c); $(`[data-display="${c}"]`).checked = false; }
    save(); render(); relay && relay.send({ t: 'meta', langs: S.targets });
  });
  $$('[data-display]').forEach(cb => cb.onchange = () => {
    const c = cb.dataset.display;
    if (cb.checked && !S.targets.includes(c)) { S.targets.push(c); $(`[data-target="${c}"]`).checked = true; }
    S.display = LANGS.map(l => l.code).filter(x => x === c ? cb.checked : S.display.includes(x));
    save(); render();
  });
}

const FIELDS = ['translator', 'trKey', 'trRegion', 'interimTr', 'showSrcTag', 'fontSize', 'lines', 'layout',
  'theme', 'relay', 'azureConn', 'azureHub', 'firebaseConfig', 'room', 'relayInterim', 'hostPin'];

let pinTimer = null;
function bindForm() {
  for (const f of FIELDS) {
    const el = document.getElementById(f);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!S[f]; else el.value = S[f];
    const ev = (el.tagName === 'SELECT' || el.type === 'checkbox') ? 'change' : 'input';
    el.addEventListener(ev, () => {
      S[f] = el.type === 'checkbox' ? el.checked : (el.type === 'range' ? Number(el.value) : el.value.trim());
      save(); syncVisibility(); applyDisplay();
      if (['relay', 'azureConn', 'azureHub'].includes(f)) restartRelay();
      else if (f === 'hostPin' || f === 'firebaseConfig') { clearTimeout(pinTimer); pinTimer = setTimeout(restartRelay, 800); }
    });
  }
  $('#btnNewRoom').onclick = () => { S.room = newRoom(); $('#room').value = S.room; save(); restartRelay(); };
}

function syncVisibility() {
  const srvPubsub = !!(SERVER && SERVER.pubsub);
  $('#azTrBox').classList.toggle('hidden', S.translator !== 'azure');
  localStatus();
  $('#relayManaged').classList.toggle('hidden', !(srvPubsub && S.relay === 'azure'));
  $('#azRelayBox').classList.toggle('hidden', S.relay !== 'azure' || srvPubsub);
  $('#fbBox').classList.toggle('hidden', S.relay !== 'firebase');
  $$('#speakLangBox .seg').forEach(b => b.classList.toggle('active', b.dataset.lang === S.speakLang));
  $('#fontOut').textContent = S.fontSize + 'px';
  $('#linesOut').textContent = S.lines;
}

function applyDisplay() {
  document.body.classList.remove('theme-dark', 'theme-light', 'theme-green');
  document.body.classList.add('theme-' + S.theme);
  document.documentElement.style.setProperty('--cap-size', S.fontSize + 'px');
  const n = S.display.length;
  const layout = S.layout === 'auto' ? (n <= 2 ? 'rows' : (n <= 4 ? 'grid2' : 'grid3')) : S.layout;
  $('#panels').dataset.layout = layout;
  render();
}

/* ------------------------------------------------------------------ status */
function status(msg, level = 'info') {
  $('#statusMsg').textContent = msg;
  $('#statusDot').className = 'sdot ' + level;
}

/* ------------------------------------------------------------------ segments */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Safety net on this screen too: the same sentence arriving again under a new id stays on its line.
const DUP_MS = 6000;
const dupAlias = new Map();
const normT = (t) => (t || '').toLowerCase().replace(/[\s.,!?;:'"()\-…、。，！？]/g, '');
const relatedT = (a, b) => !!a && !!b && (a === b || a.startsWith(b) || b.startsWith(a));
/** Returns the seg to apply (possibly re-pointed to an existing line) or null to ignore an echo. */
function canon(seg) {
  if (segMap.has(seg.id)) return seg;
  let target = dupAlias.has(seg.id) ? segMap.get(dupAlias.get(seg.id)) : null;
  if (target && !relatedT(normT(target.text), normT(seg.text))) { dupAlias.delete(seg.id); return seg; }
  if (!target) {
    const last = segs[segs.length - 1];
    if (!(last && last.src === seg.src && Date.now() - (last.at || 0) < DUP_MS && relatedT(normT(last.text), normT(seg.text)))) return seg;
    target = last; dupAlias.set(seg.id, last.id);
  }
  if (normT(seg.text).length <= normT(target.text).length) { target.at = Date.now(); return null; }
  return { ...seg, id: target.id };
}

function upsert(seg, final) {
  let s = segMap.get(seg.id);
  if (!s) {
    s = { id: seg.id, src: seg.src, text: '', tr: {}, final: false };
    segMap.set(seg.id, s); segs.push(s);
    while (segs.length > MAX_KEEP) segMap.delete(segs.shift().id);
  }
  s.src = seg.src;
  s.text = seg.text;
  s.final = final;
  s.at = Date.now();
  if (seg.tr) Object.assign(s.tr, seg.tr);
  s.tr[s.src] = s.text;
  return s;
}

function clearAll() {
  segs.length = 0; segMap.clear(); dupAlias.clear(); render();
  relay && relay.send({ t: 'clear' });
}

let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; doRender(); });
}

function doRender() {
  const isEmpty = !(segs.length > 0 || running);
  $('#empty').classList.toggle('hidden', !isEmpty);
  const panels = $('#panels');
  panels.classList.toggle('hidden', isEmpty);
  const want = S.display.join(',');
  if (panels.dataset.langs !== want) {
    panels.dataset.langs = want;
    panels.innerHTML = S.display.map(c => `
      <section class="panel" data-lang="${c}" lang="${byCode[c].google}">
        <div class="panel-head"><span class="flag">${byCode[c].flag}</span> ${byCode[c].native}</div>
        <div class="panel-body"></div>
      </section>`).join('');
  }
  const finals = segs.filter(s => s.final);
  const interim = segs.length && !segs[segs.length - 1].final ? segs[segs.length - 1] : null;
  const n = Math.max(1, S.lines);
  const show = interim ? [...(n > 1 ? finals.slice(-(n - 1)) : []), interim] : finals.slice(-n);

  for (const panel of panels.children) {
    const c = panel.dataset.lang;
    const html = show.map(s => {
      const txt = s.tr[c];
      const tag = S.showSrcTag && s.src !== c ? `<span class="srctag">${byCode[s.src]?.flag || s.src}</span>` : '';
      if (txt == null || txt === '') return `<p class="line ${s.final ? '' : 'interim'}">${tag}<span class="typing"><i></i><i></i><i></i></span></p>`;
      return `<p class="line ${s.final ? '' : 'interim'}">${tag}${esc(txt)}</p>`;
    }).join('');
    const body = panel.querySelector('.panel-body');
    if (body.innerHTML !== html) {
      body.innerHTML = html;
      body.scrollTop = body.scrollHeight;
    }
  }
}

/* ------------------------------------------------------------------ relay (live push only) */
let lastRelaySend = 0, relayTimer = null, pendingInterim = null;
const pack = (s) => ({ id: s.id, src: s.src, text: s.text, tr: s.tr, final: s.final });

function relaySeg(s) {
  if (!relay) return;
  if (s.final) {
    clearTimeout(relayTimer); relayTimer = null; pendingInterim = null;
    relay.send({ t: 'seg', seg: pack(s) });
    return;
  }
  if (!S.relayInterim) return;
  const gap = relay.kind === 'azure' ? 1500 : 500;
  pendingInterim = s;
  const now = Date.now();
  if (now - lastRelaySend >= gap) {
    lastRelaySend = now; relay.send({ t: 'seg', seg: pack(s) }); pendingInterim = null;
  } else if (!relayTimer) {
    relayTimer = setTimeout(() => {
      relayTimer = null;
      if (pendingInterim && !pendingInterim.final) { lastRelaySend = Date.now(); relay.send({ t: 'seg', seg: pack(pendingInterim) }); }
      pendingInterim = null;
    }, gap - (now - lastRelaySend));
  }
}

async function restartRelay() {
  if (relay) { try { relay.close(); } catch {} relay = null; }
  viewerCount = 0; updateViewerCount();
  if (S.relay === 'off') return;
  if (S.relay === 'firebase' && !fbConfig()) {
    status('วาง Firebase config ในตั้งค่าข้อ 4 เพื่อเปิดช่องทางมือถือ', 'warn');
    return;
  }
  if (S.relay === 'azure' && SERVER && SERVER.pubsub && SERVER.pinRequired && !S.hostPin) {
    status('ใส่ PIN ผู้จัดประชุมใน ตั้งค่า > Server บริษัท เพื่อเปิดช่องทางมือถือ', 'warn');
    return;
  }
  relayError = '';
  try {
    relay = await createHostRelay(S.relay, {
      room: S.room, azureConn: S.azureConn, azureHub: S.azureHub, firebaseConfig: fbConfig(),
      server: !!(SERVER && SERVER.pubsub), pin: S.hostPin,
    }, {
      onStatus: (m, l) => status(m, l),
      onViewers: (n, approx) => { viewerCount = n; updateViewerCount(approx); },
      getMeta: () => ({ t: 'meta', langs: S.targets }),
    });
    relay.send({ t: 'meta', langs: S.targets });
    if (!$('#shareModal').classList.contains('hidden')) openShare();
  } catch (e) {
    relay = null;
    relayError = e.message;
    status('Relay: ' + e.message, 'error');
  }
}
function updateViewerCount(approx) {
  $('#viewerCount').textContent = (S.relay === 'off' || S.relay === 'firebase') ? '' :
    approx ? `มือถือเชื่อมต่อ ${viewerCount} ครั้ง` : `มือถือออนไลน์ ${viewerCount} เครื่อง`;
}

/* ------------------------------------------------------------------ translation */
const trSettings = () => ({ translator: S.translator, azureTranslator: { key: S.trKey, region: S.trRegion }, pin: S.hostPin });
const merge = (s, tr) => { for (const [k, v] of Object.entries(tr || {})) if (v) s.tr[k] = v; };

// Final sentence: translate, and retry once for any language that failed.
async function translateSeg(s, retry = true) {
  try {
    const tr = await translateAll(s.text, s.src, S.targets, trSettings());
    if (segMap.get(s.id) !== s) return; // already scrolled out of memory
    merge(s, tr);
    render(); relaySeg(s);
    if (retry && S.targets.some(t => !tr[t])) setTimeout(() => segMap.get(s.id) === s && translateSeg(s, false), 1500);
  } catch (e) {
    status('แปลไม่สำเร็จ: ' + e.message, 'warn');
  }
}

// While speaking: translate the sentence in progress every ~1-1.5 s so phones see it live.
let trTimer = null, trBusy = false, trCooldown = 0, lastTrText = '', liveSeg = null;
function scheduleLiveTr() {
  if (DEMO || !S.interimTr || trTimer || trBusy || Date.now() < trCooldown) return;
  trTimer = setTimeout(async () => {
    trTimer = null;
    const cur = liveSeg;
    if (!cur || cur.final || cur.text === lastTrText) return;
    trBusy = true;
    const snap = cur.text;
    try {
      const tr = await translateAll(snap, cur.src, S.targets, trSettings());
      const got = S.targets.filter(t => t !== cur.src && tr[t]).length;
      if (got === 0 && S.targets.length > 1) throw new Error('rate limited');
      lastTrText = snap;
      if (!cur.final && segMap.get(cur.id) === cur) { merge(cur, tr); cur.tr[cur.src] = cur.text; render(); relaySeg(cur); }
    } catch {
      trCooldown = Date.now() + 30000; // back off if the translator throttles us
      status('แปลระหว่างพูดถูกจำกัดชั่วคราว จะกลับมาใน 30 วินาที (คำแปลทั้งประโยคยังทำงานปกติ)', 'warn');
    }
    trBusy = false;
    if (liveSeg && !liveSeg.final) scheduleLiveTr();
  }, S.translator === 'google' ? 1500 : S.translator === 'local' ? 600 : 900);
}

/* ------------------------------------------------------------------ engine callbacks */
// The spoken-language switch can be wrong (pressed E by accident). Thai and English use
// different scripts, so the text itself says which one it is.
const THAI_RE = /[\u0E00-\u0E7F]/;
let srcMismatch = 0;
function fixSrc(seg, isFinal) {
  let src = seg.src;
  if (THAI_RE.test(seg.text)) src = 'th';
  else if (/[a-z]/i.test(seg.text) && seg.src === 'th') src = 'en';
  if (isFinal) {
    srcMismatch = src !== S.speakLang ? srcMismatch + 1 : 0;
    if (srcMismatch >= 2) status(`ภาษาที่พูดตั้งไว้เป็น ${byCode[S.speakLang].native} แต่ได้ยินเป็น ${byCode[src].native} กดปุ่ม ${src === 'th' ? 'TH (หรือคีย์ T)' : 'EN (หรือคีย์ E)'} ด้านบนเพื่อให้ฟังแม่นขึ้น`, 'warn');
  }
  return src === seg.src ? seg : { ...seg, src };
}

function onInterim(seg) {
  if (!DEMO) seg = fixSrc(seg, false);
  seg = canon(seg); if (!seg) return;
  const s = upsert(seg, false);
  liveSeg = s;
  scheduleLiveTr();
  render(); relaySeg(s);
}

function onFinal(seg) {
  if (!DEMO) seg = fixSrc(seg, true);
  seg = canon(seg); if (!seg) return;
  const s = upsert(seg, true);
  if (liveSeg === s) liveSeg = null;
  lastTrText = '';
  render(); relaySeg(s);
  if (!DEMO) translateSeg(s); // live translations stay on screen until the final ones arrive
}

/* ------------------------------------------------------------------ on-device translator */
function localStatus() {
  const el = $('#localStat');
  if (!el) return;
  if (S.translator !== 'local') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  if (!localSupported()) { el.textContent = 'เบราว์เซอร์นี้ยังแปลในเครื่องไม่ได้ (ต้องใช้ Chrome 138+ หรือ Edge รุ่นใหม่) จะใช้ Google แทน'; return; }
  const others = S.targets.filter(t => t !== S.speakLang);
  const ok = localReady(S.speakLang, others);
  const google = others.filter(t => !ok.includes(t));
  el.textContent = `แปลในเครื่อง: ${ok.map(t => byCode[t].flag).join(', ') || 'กำลังเตรียม...'}` + (google.length ? ` · ใช้ Google: ${google.map(t => byCode[t].flag).join(', ')}` : '');
}
function prepLocal() {
  const sources = ['th', 'en'];
  prepareLocal(sources, S.targets, localStatus).then(localStatus);
  localStatus();
}

/* ------------------------------------------------------------------ start / stop */
async function start() {
  if (S.targets.length === 0) { status('กรุณาเลือกภาษาอย่างน้อย 1 ภาษา', 'error'); return; }
  // Must run inside the Start click: the browser only downloads translation models after a click.
  if (!DEMO && S.translator === 'local') prepLocal();
  setRunningUI('starting');
  try {
    if (DEMO) {
      engine = new DemoEngine({ targets: S.targets, onInterim, onFinal, onStatus: status });
    } else {
      if (!webSpeechSupported()) throw new Error('ต้องใช้ Google Chrome หรือ Microsoft Edge');
      if (S.translator === 'server' && SERVER?.pinRequired && !S.hostPin) throw new Error('กรุณาใส่ PIN ผู้จัดประชุม');
      if (S.translator === 'azure' && !S.trKey) throw new Error('กรุณาใส่ Azure Translator Key หรือเปลี่ยนเป็น Google');
      engine = new WebSpeechEngine({ lang: S.speakLang, onInterim, onFinal, onStatus: status, onRaw: DEBUG ? debugRaw : null });
    }
    const current = engine;
    await current.start();
    if (engine !== current) return;
    running = true;
    setRunningUI('on');
    hostBus && hostBus.postMessage({ t: 'started', tab: TAB_ID });
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
  } catch (e) {
    console.error(e);
    try { engine && await engine.stop(); } catch {}
    engine = null; running = false;
    setRunningUI('off');
    status(e.message || String(e), 'error');
    openSettings(true);
  }
}

// Only one tab may listen at a time: several open control rooms would each hear the
// microphone and send every sentence again.
const TAB_ID = Math.random().toString(36).slice(2);
const hostBus = 'BroadcastChannel' in window ? new BroadcastChannel('lmt-host') : null;
if (hostBus) hostBus.onmessage = (e) => {
  const m = e.data || {};
  if (m.tab === TAB_ID) return;
  if (m.t === 'started' && (engine || running)) {
    stop().then(() => status('หยุดฟังในแท็บนี้แล้ว เพราะมีการเริ่มแปลในแท็บ/หน้าต่างอื่น (Stopped: another tab started)', 'warn'));
  }
  if (m.t === 'hello' && (engine || running)) hostBus.postMessage({ t: 'busy', tab: TAB_ID });
  if (m.t === 'busy' && !running) status('มีห้องควบคุมอีกแท็บกำลังแปลอยู่ ถ้ากดเริ่มที่นี่ แท็บนั้นจะหยุดเอง', 'warn');
};
hostBus && hostBus.postMessage({ t: 'hello', tab: TAB_ID });

// ?debug=1 shows what the browser's speech recognition sends (on screen only, never saved).
const DEBUG = new URLSearchParams(location.search).get('debug') === '1';
const dbgLines = [];
function debugRaw(line) {
  dbgLines.push(new Date().toLocaleTimeString() + '  ' + line);
  while (dbgLines.length > 25) dbgLines.shift();
  const el = $('#dbg'); el.classList.remove('hidden'); el.textContent = dbgLines.join('\n');
}

async function stop() {
  if (!engine && !running) return;
  running = false;
  const e = engine; engine = null;
  if (e) await e.stop();
  setRunningUI('off');
  if (relay && relay.purge) relay.purge(); // live only: remove the last lines from the relay
  status('หยุดแล้ว (Stopped) · ข้อความบนจอจะหายเมื่อกด ล้างหน้าจอ หรือปิดหน้านี้', 'info');
  try { wakeLock && wakeLock.release(); } catch {}
  render();
}

function setRunningUI(state) {
  const b = $('#btnStart');
  b.classList.toggle('live', state === 'on');
  b.disabled = state === 'starting';
  b.querySelector('.lbl').textContent = state === 'on' ? 'หยุด' : state === 'starting' ? 'กำลังเริ่ม...' : 'เริ่มแปล';
}

/* ------------------------------------------------------------------ share modal */
function openShare() {
  // Always open the dialog, so the button never looks dead: show the QR, or say what is missing.
  const ready = S.relay !== 'off' && relay;
  $('#shareReady').classList.toggle('hidden', !ready);
  $('#shareSetup').classList.toggle('hidden', !!ready);
  $('#shareModal').classList.remove('hidden');
  if (!ready) {
    $('#shareSetupMsg').textContent = S.relay === 'off'
      ? 'เครื่องนี้ยังไม่ได้เลือกช่องทางส่งคำแปลไปมือถือ เลือก Firebase แล้ววาง Firebase config ในตั้งค่าข้อ 4'
      : S.relay === 'firebase' && !fbConfig()
        ? 'เครื่องนี้ยังไม่มี Firebase config วาง config ในตั้งค่าข้อ 4 ก่อน'
        : 'ช่องทางมือถือยังเชื่อมต่อไม่สำเร็จ' + (relayError ? ': ' + relayError : '');
    return;
  }
  const base = new URL('viewer.html', location.href).href;
  const url = relay.viewerUrl(base);
  $('#shareUrl').value = url;
  const qr = window.qrcode(0, 'M');
  qr.addData(url); qr.make();
  $('#qrBox').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  $('#shareNote').textContent = relay.kind === 'firebase'
    ? 'ดูได้อย่างเดียว เห็นเฉพาะคำแปลสด Firebase เก็บแค่บรรทัดล่าสุดชั่วคราว และลบทั้งห้องเมื่อหยุด ล้างหน้าจอ หรือปิดหน้านี้'
    : relay.kind === 'azure'
    ? 'ดูได้อย่างเดียว เห็นเฉพาะคำแปลสดตั้งแต่เวลาที่เข้า ไม่มีการบันทึก'
    : 'เห็นเฉพาะคำแปลสดตั้งแต่เวลาที่เข้า ไม่มีการบันทึก · ถ้าเครือข่ายบริษัทบล็อก PeerJS ให้ใช้ Azure Web PubSub';
  $('#shareModal').classList.remove('hidden');
}

/* ------------------------------------------------------------------ wiring */
function openSettings(force) {
  const open = force === true ? true : document.body.classList.contains('settings-closed');
  document.body.classList.toggle('settings-closed', !open);
}

function setSpeakLang(l) {
  S.speakLang = l; save(); syncVisibility();
  if (engine && engine.setLang) engine.setLang(l);
}

function wire() {
  $('#btnStart').onclick = () => running ? stop() : start();
  $('#btnSettings').onclick = () => openSettings();
  $('#btnShare').onclick = openShare;
  $('#btnPresent').onclick = async () => {
    document.body.classList.add('presenting');
    try { await document.documentElement.requestFullscreen(); } catch {}
  };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.body.classList.remove('presenting'); });
  $('#stage').addEventListener('dblclick', () => {
    if (document.body.classList.contains('presenting')) { document.body.classList.remove('presenting'); document.exitFullscreen?.().catch(() => {}); }
  });
  $$('#speakLangBox .seg').forEach(b => b.onclick = () => setSpeakLang(b.dataset.lang));
  document.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 't' || k === 'ธ') setSpeakLang('th');
    else if (k === 'e' || k === 'ำ') setSpeakLang('en');
    else if (k === 'escape') document.body.classList.remove('presenting');
  });
  $$('[data-close]').forEach(b => b.onclick = () => b.closest('.modal').classList.add('hidden'));
  $('#shareModal').addEventListener('click', (e) => { if (e.target.id === 'shareModal') e.target.classList.add('hidden'); });
  $('#btnCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#shareUrl').value); $('#btnCopy').textContent = 'Copied'; setTimeout(() => $('#btnCopy').textContent = 'Copy', 1500); } catch {} };
  $('#btnClear').onclick = clearAll;
  $('#btnGoRelay').onclick = () => {
    $('#shareModal').classList.add('hidden');
    openSettings(true);
    const sec = $('#secRelay'); sec.open = true;
    if (S.relay === 'off') { S.relay = 'firebase'; $('#relay').value = 'firebase'; save(); syncVisibility(); restartRelay(); }
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => (S.relay === 'firebase' ? $('#firebaseConfig') : $('#relay')).focus(), 400);
  };
  window.addEventListener('beforeunload', (e) => { if (running) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', () => { segs.length = 0; segMap.clear(); });
}

function showServer() {
  const yes = (b) => b ? 'พร้อม' : 'ไม่ได้ตั้งค่า';
  $('#secServer').classList.remove('hidden');
  $('#serverList').innerHTML = `
    <li>Azure Translator (แปลภาษา): <b>${yes(SERVER.translator)}</b></li>
    <li>Azure Web PubSub (ส่งไปมือถือ): <b>${yes(SERVER.pubsub)}</b></li>`;
  $('#pinRow').classList.toggle('hidden', !SERVER.pinRequired);
  $('#optTrServer').hidden = !SERVER.translator;
  if (FIRST_RUN) {
    if (SERVER.translator) S.translator = 'server';
    if (SERVER.pubsub) S.relay = 'azure';
    save();
    $('#translator').value = S.translator;
    $('#relay').value = S.relay;
  }
  if (S.translator === 'server' && !SERVER.translator) { S.translator = 'google'; $('#translator').value = 'google'; save(); }
}

if (DEMO) {
  // Make demo mode impossible to miss, with a one-click way back to live mode.
  const badge = document.createElement('a');
  badge.className = 'badge demo-badge';
  badge.href = location.pathname;
  badge.title = 'คลิกเพื่อออกจากโหมดสาธิต และฟังเสียงจริงจากไมค์';
  badge.textContent = 'โหมดสาธิต · คลิกเพื่อใช้งานจริง';
  document.querySelector('.controls').prepend(badge);
}

buildLangRows();
bindForm();
wire();
syncVisibility();
applyDisplay();
(async () => {
  await fbDefaultReady;
  SERVER = await detectServer();
  if (SERVER) showServer();
  else if (S.translator === 'server') { S.translator = 'google'; $('#translator').value = 'google'; save(); }
  syncVisibility();
  restartRelay();
  if (DEMO) status('Demo mode: กด เริ่มแปล เพื่อดูตัวอย่าง (ไม่ใช้ไมค์)', 'info');
  else if (!webSpeechSupported()) status('เบราว์เซอร์นี้ไม่รองรับการฟังเสียง กรุณาใช้ Google Chrome หรือ Microsoft Edge', 'warn');
  else if (SERVER) status('เชื่อมต่อ server บริษัทแล้ว พร้อมใช้งาน', 'ok');
})();
