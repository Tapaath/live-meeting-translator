import { LANGS, byCode } from './langs.js';
import { listMicrophones } from './audio.js';
import { translateAll } from './translator.js';
import { WebSpeechEngine, webSpeechSupported } from './engine-webspeech.js';
import { AzureSpeechEngine } from './engine-azure.js';
import { createHostRelay } from './relay.js';
import { DemoEngine } from './engine-demo.js';
import { detectServer, api } from './server.js';

const DEMO = new URLSearchParams(location.search).has('demo');

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const STORE = 'lmt.settings.v1';

/* ------------------------------------------------------------------ settings */
const DEFAULTS = {
  engine: 'free',
  freeLang: 'th',
  sourceMode: 'auto',
  audioSource: 'mic',
  deviceId: '',
  azureKey: '',
  azureRegion: 'southeastasia',
  phrases: 'Thai Wah',
  translator: 'google',
  trKey: '',
  trRegion: 'southeastasia',
  interimTr: false,
  targets: LANGS.map(l => l.code),
  display: ['th', 'en'],
  showSrcTag: true,
  fontSize: 34,
  lines: 3,
  layout: 'auto',
  theme: 'dark',
  relay: 'off',
  azureConn: '',
  azureHub: 'livetranslate',
  room: '',
  relayInterim: true,
  hostPin: '',
};

const newRoom = () => Array.from(crypto.getRandomValues(new Uint8Array(6)))
  .map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

const FIRST_RUN = !localStorage.getItem(STORE);
let SERVER = null; // company server capabilities (Azure Static Web Apps /api)
let S = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}') };
if (!S.room) S.room = newRoom();
const save = () => localStorage.setItem(STORE, JSON.stringify(S));
save();

/* ------------------------------------------------------------------ state */
const segs = [];            // ordered list of segments
const segMap = new Map();   // id -> segment
let engine = null;
let relay = null;
let running = false;
let wakeLock = null;
let viewerCount = 0;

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
    save(); render(); warnRestart();
  });
  $$('[data-display]').forEach(cb => cb.onchange = () => {
    const c = cb.dataset.display;
    if (cb.checked && !S.targets.includes(c)) { S.targets.push(c); $(`[data-target="${c}"]`).checked = true; warnRestart(); }
    S.display = LANGS.map(l => l.code).filter(x => x === c ? cb.checked : S.display.includes(x));
    save(); render();
  });
}

const FIELDS = ['azureKey', 'azureRegion', 'sourceMode', 'audioSource', 'deviceId', 'phrases', 'translator',
  'trKey', 'trRegion', 'interimTr', 'showSrcTag', 'fontSize', 'lines', 'layout', 'theme', 'relay',
  'azureConn', 'azureHub', 'room', 'relayInterim', 'hostPin'];

let pinTimer = null;
function bindForm() {
  $$('input[name=engine]').forEach(r => {
    r.checked = r.value === S.engine;
    r.onchange = () => { S.engine = r.value; save(); syncVisibility(); warnRestart(); };
  });
  for (const f of FIELDS) {
    const el = document.getElementById(f);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = !!S[f]; else el.value = S[f];
    const ev = (el.tagName === 'SELECT' || el.type === 'checkbox') ? 'change' : 'input';
    el.addEventListener(ev, () => {
      S[f] = el.type === 'checkbox' ? el.checked : (el.type === 'range' ? Number(el.value) : el.value.trim());
      save(); syncVisibility(); applyDisplay();
      if (['relay', 'azureConn', 'azureHub'].includes(f)) restartRelay();
      else if (f === 'hostPin') { clearTimeout(pinTimer); pinTimer = setTimeout(restartRelay, 700); }
      else if (!['fontSize', 'lines', 'layout', 'theme', 'showSrcTag', 'interimTr', 'relayInterim'].includes(f)) warnRestart();
      if (['showSrcTag'].includes(f)) render();
    });
  }
  $('#btnNewRoom').onclick = () => { S.room = newRoom(); $('#room').value = S.room; save(); restartRelay(); };
}

function syncVisibility() {
  const az = S.engine === 'azure';
  $('#secAzure').classList.toggle('hidden', !az);
  $('#secFree').classList.toggle('hidden', az);
  $('#azTrBox').classList.toggle('hidden', S.translator !== 'azure');
  const srvSpeech = !!(SERVER && SERVER.speech), srvPubsub = !!(SERVER && SERVER.pubsub);
  $('#azureKeyBox').classList.toggle('hidden', srvSpeech);
  $('#speechManaged').classList.toggle('hidden', !srvSpeech);
  $('#relayManaged').classList.toggle('hidden', !(srvPubsub && S.relay === 'azure'));
  $('#micRow').classList.toggle('hidden', S.audioSource === 'meeting');
  $('#azRelayBox').classList.toggle('hidden', S.relay !== 'azure' || srvPubsub);
  $('#speakLangBox').classList.toggle('hidden', az && S.sourceMode === 'auto');
  $('#autoLangBadge').classList.toggle('hidden', !(az && S.sourceMode === 'auto'));
  $$('#speakLangBox .seg').forEach(b => b.classList.toggle('active', b.dataset.lang === currentSpeakLang()));
  $('#fontOut').textContent = S.fontSize + 'px';
  $('#linesOut').textContent = S.lines;
}

function currentSpeakLang() { return S.engine === 'azure' ? (S.sourceMode === 'auto' ? 'th' : S.sourceMode) : S.freeLang; }

function applyDisplay() {
  document.body.classList.remove('theme-dark', 'theme-light', 'theme-green');
  document.body.classList.add('theme-' + S.theme);
  document.documentElement.style.setProperty('--cap-size', S.fontSize + 'px');
  const n = S.display.length;
  const layout = S.layout === 'auto' ? (n <= 2 ? 'rows' : (n <= 4 ? 'grid2' : 'grid3')) : S.layout;
  $('#panels').dataset.layout = layout;
  render();
}

function warnRestart() { if (running) status('เปลี่ยนการตั้งค่าแล้ว กด หยุด แล้ว เริ่มแปล ใหม่เพื่อให้มีผล', 'warn'); }

async function fillMics() {
  const mics = await listMicrophones();
  const sel = $('#deviceId');
  sel.innerHTML = '<option value="">ค่าเริ่มต้นของระบบ (Default)</option>' +
    mics.filter(m => m.deviceId && m.deviceId !== 'default')
      .map((m, i) => `<option value="${m.deviceId}">${m.label || 'Microphone ' + (i + 1)}</option>`).join('');
  sel.value = S.deviceId || '';
}

/* ------------------------------------------------------------------ status */
function status(msg, level = 'info') {
  $('#statusMsg').textContent = msg;
  $('#statusDot').className = 'sdot ' + level;
}
function level(v) { $('#meterBar').style.width = Math.round(v * 100) + '%'; }

/* ------------------------------------------------------------------ segments */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function upsert(seg, final) {
  let s = segMap.get(seg.id);
  if (!s) {
    s = { id: seg.id, ts: Date.now(), src: seg.src, text: '', tr: {}, final: false };
    segMap.set(seg.id, s); segs.push(s);
    if (segs.length > 500) segMap.delete(segs.shift().id);
  }
  s.src = seg.src;
  s.text = seg.text;
  s.final = final;
  // Keep previous translations while a new interim has no translation yet (less flicker)
  if (seg.tr) Object.assign(s.tr, seg.tr);
  s.tr[s.src] = s.text;
  return s;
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
  // Last N finals + the current interim (if any)
  const finals = segs.filter(s => s.final).slice(-S.lines);
  const interim = segs.length && !segs[segs.length - 1].final ? segs[segs.length - 1] : null;
  const n = Math.max(1, S.lines);
  const show = interim ? [...(n > 1 ? finals.slice(-(n - 1)) : []), interim] : finals;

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

/* ------------------------------------------------------------------ relay */
let lastRelaySend = 0, relayTimer = null, pendingInterim = null;
const pack = (s) => ({ id: s.id, ts: s.ts, src: s.src, text: s.text, tr: s.tr, final: s.final });

function relaySeg(s) {
  if (!relay) return;
  if (s.final) {
    clearTimeout(relayTimer); pendingInterim = null;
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
  if (S.relay === 'azure' && SERVER && SERVER.pubsub && SERVER.pinRequired && !S.hostPin) {
    status('ใส่ PIN ผู้จัดประชุมใน ตั้งค่า > Server บริษัท เพื่อเปิดช่องทางมือถือ', 'warn');
    return;
  }
  try {
    relay = await createHostRelay(S.relay, {
      room: S.room, azureConn: S.azureConn, azureHub: S.azureHub,
      server: !!(SERVER && SERVER.pubsub), pin: S.hostPin,
    }, {
      onStatus: (m, l) => status(m, l),
      onViewers: (n, approx) => { viewerCount = n; updateViewerCount(approx); },
      getHistory: () => segs.filter(s => s.final).slice(-30).map(pack),
    });
    relay.send({ t: 'meta', langs: S.targets });
    if (!$('#shareModal').classList.contains('hidden')) openShare();
  } catch (e) {
    relay = null;
    status('Relay: ' + e.message, 'error');
  }
}
function updateViewerCount(approx) {
  $('#viewerCount').textContent = S.relay === 'off' ? '' :
    approx ? `มือถือเชื่อมต่อ ${viewerCount} ครั้ง` : `มือถือออนไลน์ ${viewerCount} เครื่อง`;
}

/* ------------------------------------------------------------------ translation (free mode) */
let interimTrTimer = null, interimTrBusy = false;

const trSettings = () => ({ translator: S.translator, azureTranslator: { key: S.trKey, region: S.trRegion }, pin: S.hostPin });

async function translateSeg(s) {
  try {
    const tr = await translateAll(s.text, s.src, S.targets, trSettings());
    // The segment may have been finalised / changed while we waited.
    if (segMap.get(s.id) !== s) return;
    Object.assign(s.tr, tr);
    render(); relaySeg(s);
  } catch (e) {
    status('แปลไม่สำเร็จ: ' + e.message, 'warn');
  }
}

/* ------------------------------------------------------------------ engine callbacks */
function onInterim(seg) {
  const s = upsert(seg, false);
  if (S.engine === 'free' && !DEMO) {
    // Clear stale translations of an interim so other languages show "typing" until translated
    if (S.interimTr && !interimTrTimer) {
      interimTrTimer = setTimeout(async () => {
        interimTrTimer = null;
        if (interimTrBusy || s.final) return;
        interimTrBusy = true;
        const snapshot = s.text;
        try {
          const tr = await translateAll(snapshot, s.src, S.targets, trSettings());
          if (!s.final && s.text.startsWith(snapshot.slice(0, 5))) { Object.assign(s.tr, tr); s.tr[s.src] = s.text; render(); }
        } catch {}
        interimTrBusy = false;
      }, 1800);
    }
  }
  render(); relaySeg(s);
}

function onFinal(seg) {
  const s = upsert(seg, true);
  if (S.engine === 'free' && !DEMO) {
    // Drop interim-era translations; real ones arrive shortly.
    for (const k of Object.keys(s.tr)) if (k !== s.src) delete s.tr[k];
    render(); relaySeg(s);
    translateSeg(s);
  } else {
    render(); relaySeg(s);
  }
}

/* ------------------------------------------------------------------ start / stop */
async function start() {
  if (S.targets.length === 0) { status('กรุณาเลือกภาษาอย่างน้อย 1 ภาษา', 'error'); return; }
  setRunningUI('starting');
  try {
    if (DEMO) {
      engine = new DemoEngine({ targets: S.targets, onInterim, onFinal, onStatus: status });
    } else if (S.engine === 'azure') {
      engine = new AzureSpeechEngine({
        key: S.azureKey, region: S.azureRegion, sourceMode: S.sourceMode, targets: S.targets,
        getToken: SERVER && SERVER.speech ? () => api('speech-token', { pin: S.hostPin }) : null,
        audioSource: S.audioSource, deviceId: S.deviceId,
        phrases: S.phrases.split(',').map(x => x.trim()).filter(Boolean),
        onInterim, onFinal, onStatus: status, onLevel: level,
        onFatal: (msg) => stop(true).then(() => status(msg + ' · ตรวจสอบ Key / Region / อินเทอร์เน็ต', 'error')),
      });
    } else {
      if (!webSpeechSupported()) throw new Error('โหมดฟรีต้องใช้ Google Chrome หรือ Microsoft Edge');
      if (S.translator === 'server' && SERVER?.pinRequired && !S.hostPin) throw new Error('กรุณาใส่ PIN ผู้จัดประชุม');
      if (S.translator === 'azure' && !S.trKey) throw new Error('กรุณาใส่ Azure Translator Key หรือเปลี่ยนเป็น Google');
      engine = new WebSpeechEngine({ lang: S.freeLang, onInterim, onFinal, onStatus: status });
    }
    const current = engine;
    await current.start();
    if (engine !== current) return; // stopped (e.g. fatal error) while starting
    running = true;
    setRunningUI('on');
    fillMics();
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

async function stop(quiet) {
  if (!engine && !running) return;
  running = false;
  const e = engine; engine = null;
  if (e) await e.stop();
  level(0);
  setRunningUI('off');
  if (!quiet) status('หยุดแล้ว (Stopped)', 'info');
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
  if (S.relay === 'off') {
    openSettings(true);
    document.querySelectorAll('#settings details')[4].open = true;
    $('#relay').focus();
    status('เลือกช่องทางส่งคำแปลไปมือถือในข้อ 5 ก่อน (PeerJS ฟรี หรือ Azure Web PubSub)', 'warn');
    return;
  }
  if (!relay) { status('Relay ยังไม่พร้อม ตรวจสอบการตั้งค่าข้อ 5', 'error'); return; }
  const base = new URL('viewer.html', location.href).href;
  const url = relay.viewerUrl(base);
  $('#shareUrl').value = url;
  const qr = window.qrcode(0, 'M');
  qr.addData(url); qr.make();
  $('#qrBox').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  $('#shareNote').textContent = relay.kind === 'azure'
    ? 'ลิงก์นี้ใช้ได้ 12 ชั่วโมง ดูได้อย่างเดียว ส่งข้อความเข้าห้องไม่ได้'
    : 'ห้องนี้ทำงานตราบที่หน้านี้ยังเปิดอยู่ หากเครือข่ายบริษัทบล็อก WebRTC ให้ใช้ Azure Web PubSub';
  $('#shareModal').classList.remove('hidden');
}

/* ------------------------------------------------------------------ export */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const tstr = (ts) => new Date(ts).toLocaleTimeString('th-TH', { hour12: false });

function exportCsv() {
  const finals = segs.filter(s => s.final);
  const cols = S.targets;
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Time', 'Source', ...cols.map(c => byCode[c].name)].map(q).join(',')];
  for (const s of finals) rows.push([tstr(s.ts), s.src.toUpperCase(), ...cols.map(c => s.tr[c])].map(q).join(','));
  download(`meeting-transcript-${stamp()}.csv`, '﻿' + rows.join('\r\n'), 'text/csv;charset=utf-8');
}
function exportTxt() {
  const finals = segs.filter(s => s.final);
  const out = finals.map(s => [`[${tstr(s.ts)}] (${s.src.toUpperCase()}) ${s.text}`,
    ...S.targets.filter(c => c !== s.src).map(c => `    ${c.toUpperCase()}: ${s.tr[c] ?? ''}`)].join('\n'));
  download(`meeting-transcript-${stamp()}.txt`, out.join('\n\n'), 'text/plain;charset=utf-8');
}

/* ------------------------------------------------------------------ wiring */
function openSettings(force) {
  const open = force === true ? true : document.body.classList.contains('settings-closed');
  document.body.classList.toggle('settings-closed', !open);
}

function setSpeakLang(l) {
  if (S.engine === 'azure') {
    if (S.sourceMode === 'auto') return;
    S.sourceMode = l; $('#sourceMode').value = l; save(); syncVisibility(); warnRestart(); return;
  }
  S.freeLang = l; save(); syncVisibility();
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
  $('#btnCsv').onclick = exportCsv;
  $('#btnTxt').onclick = exportTxt;
  $('#btnClear').onclick = () => { segs.length = 0; segMap.clear(); render(); relay && relay.send({ t: 'clear' }); };
  window.addEventListener('beforeunload', (e) => { if (running) { e.preventDefault(); e.returnValue = ''; } });
}

function showServer() {
  const yes = (b) => b ? 'พร้อม' : 'ไม่ได้ตั้งค่า';
  $('#secServer').classList.remove('hidden');
  $('#serverList').innerHTML = `
    <li>Azure Speech (โหมด Azure): <b>${yes(SERVER.speech)}</b></li>
    <li>Azure Translator (โหมดฟรี): <b>${yes(SERVER.translator)}</b></li>
    <li>Azure Web PubSub (มือถือ): <b>${yes(SERVER.pubsub)}</b></li>`;
  $('#pinRow').classList.toggle('hidden', !SERVER.pinRequired);
  $('#optTrServer').hidden = !SERVER.translator;
  if (FIRST_RUN) {
    if (SERVER.speech) S.engine = 'azure';
    if (SERVER.translator) S.translator = 'server';
    if (SERVER.pubsub) S.relay = 'azure';
    save();
    $$('input[name=engine]').forEach(r => r.checked = r.value === S.engine);
    $('#translator').value = S.translator;
    $('#relay').value = S.relay;
  }
  if (S.translator === 'server' && !SERVER.translator) { S.translator = 'google'; $('#translator').value = 'google'; save(); }
}

buildLangRows();
bindForm();
wire();
syncVisibility();
applyDisplay();
fillMics();
(async () => {
  SERVER = await detectServer();
  if (SERVER) showServer();
  else if (S.translator === 'server') { S.translator = 'google'; $('#translator').value = 'google'; save(); }
  syncVisibility();
  restartRelay();
  if (DEMO) status('Demo mode: กด เริ่มแปล เพื่อดูตัวอย่าง (ไม่ใช้ไมค์)', 'info');
  else if (SERVER) status('เชื่อมต่อ server บริษัทแล้ว พร้อมใช้งาน', 'ok');
  else if (!webSpeechSupported() && S.engine === 'free') status('เบราว์เซอร์นี้ไม่รองรับโหมดฟรี กรุณาใช้ Chrome หรือ Edge หรือเปลี่ยนเป็นโหมด Azure', 'warn');
})();
