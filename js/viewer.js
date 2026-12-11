import { LANGS, byCode } from './langs.js?v=20261211a';
import { createViewerRelay } from './relay.js?v=20261211a';

const $ = (s) => document.querySelector(s);
const STORE = 'lmt.viewer.v1'; // display preferences only, never captions
const MAX_KEEP = 12;          // captions held in memory / on screen
// Phones and tablets always get the normal full page: no pop-up window, no caption-bar mode.
const UA = navigator.userAgent;
const MOBILE = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(UA)
  || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) // iPadOS reports itself as a Mac
  || matchMedia('(pointer: coarse)').matches;
const CAN_PIP = !MOBILE && 'documentPictureInPicture' in window;
const BAR = !MOBILE && new URLSearchParams(location.search).get('bar') === '1'; // horizontal caption-bar window

const T = {
  en: { choose: 'Choose your language', original: 'Original', speak: 'Read aloud', waiting: 'Waiting for captions…', latest: 'Latest ↓', novoice: 'No voice for this language on this device' },
  th: { choose: 'เลือกภาษาของคุณ', original: 'ต้นฉบับ', speak: 'อ่านออกเสียง', waiting: 'รอคำบรรยาย…', latest: 'ล่าสุด ↓', novoice: 'อุปกรณ์นี้ไม่มีเสียงอ่านภาษานี้' },
  vi: { choose: 'Chọn ngôn ngữ của bạn', original: 'Bản gốc', speak: 'Đọc to', waiting: 'Đang chờ phụ đề…', latest: 'Mới nhất ↓', novoice: 'Thiết bị không có giọng đọc cho ngôn ngữ này' },
  zh: { choose: '选择您的语言', original: '原文', speak: '朗读', waiting: '等待字幕…', latest: '最新 ↓', novoice: '此设备没有该语言的语音' },
  km: { choose: 'ជ្រើសរើសភាសារបស់អ្នក', original: 'អត្ថបទដើម', speak: 'អានឮៗ', waiting: 'កំពុងរង់ចាំអក្សររត់…', latest: 'ថ្មីបំផុត ↓', novoice: 'ឧបករណ៍នេះមិនមានសំឡេងសម្រាប់ភាសានេះទេ' },
  id: { choose: 'Pilih bahasa Anda', original: 'Asli', speak: 'Bacakan', waiting: 'Menunggu teks…', latest: 'Terbaru ↓', novoice: 'Tidak ada suara untuk bahasa ini di perangkat ini' },
  my: { choose: 'သင့်ဘာသာစကားကို ရွေးပါ', original: 'မူရင်း', speak: 'အသံဖြင့်ဖတ်ရန်', waiting: 'စာတန်းကို စောင့်နေသည်…', latest: 'နောက်ဆုံး ↓', novoice: 'ဤစက်တွင် ဤဘာသာအတွက် အသံမရှိပါ' },
};

const P = { lang: '', orig: false, speak: false, size: 26, theme: 'dark', ...JSON.parse(localStorage.getItem(STORE) || '{}') };
const save = () => localStorage.setItem(STORE, JSON.stringify(P));
const t = (k) => (T[P.lang] || T.en)[k];

const segs = [];
// Pop-up bar: three languages, one line each.
const BAR_LANGS = ['en', 'th', 'vi'];
const bar = { root: document.getElementById('vBar'), dot: document.getElementById('capDot'), rows: {} };
document.getElementById('capRows').innerHTML = BAR_LANGS.map(c =>
  `<div class="cap-row" data-l="${c}"><b class="cap-tag">${c.toUpperCase()}</b><div class="cap-line"><span class="cap-txt"></span></div></div>`).join('');
for (const c of BAR_LANGS) bar.rows[c] = bar.root.querySelector(`.cap-row[data-l="${c}"] .cap-txt`);

const segMap = new Map();
let relayMsg = ''; // connection status shown while there are no captions
let available = null; // languages the host is translating into
let follow = true;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ------------------------------------------------ picker */
function showPicker() {
  const langs = LANGS.filter(l => !available || available.includes(l.code));
  $('#vPickTitle').innerHTML = esc(t('choose')) + (P.lang && P.lang !== 'en' ? '<br><small>Choose your language</small>' : '');
  $('#vPickGrid').innerHTML = langs.map(l => `<button data-l="${l.code}" class="${l.code === P.lang ? 'active' : ''}" lang="${l.google}"><b>${l.native}</b><small>${l.name}</small></button>`).join('');
  $('#vPickGrid').querySelectorAll('button').forEach(b => b.onclick = () => {
    P.lang = b.dataset.l; save(); $('#vPicker').classList.add('hidden'); applyUi(); renderAll();
  });
  $('#vPicker').classList.remove('hidden');
}

/* ------------------------------------------------ ui */
function applyUi() {
  const l = byCode[P.lang];
  document.documentElement.lang = l ? l.google : 'en';
  $('#vLangBtn').textContent = l ? `${l.native} ▾` : '…';
  $('#vOrig').textContent = t('original');
  $('#vOrig').classList.toggle('on', P.orig);
  $('#vSpeak').textContent = t('speak');
  $('#vSpeak').classList.toggle('on', P.speak);
  $('#vWaiting').textContent = relayMsg || t('waiting');
  $('#vLatest').textContent = t('latest');
  document.documentElement.style.setProperty('--v-size', P.size + 'px');
  document.body.classList.toggle('theme-dark', P.theme !== 'light');
  document.body.classList.toggle('theme-light', P.theme === 'light');
  renderBar();
}

function segHtml(s) {
  const main = s.tr && s.tr[P.lang];
  const body = main ? esc(main) : '<span class="typing"><i></i><i></i><i></i></span>';
  const orig = P.orig && s.src !== P.lang
    ? `<div class="vorig"><span class="srctag">${byCode[s.src]?.flag || s.src}</span>${esc(s.text)}</div>` : '';
  return `<article class="vseg ${s.final ? '' : 'interim'}" data-id="${s.id}" lang="${byCode[P.lang]?.google || ''}"><div class="vmain">${body}</div>${orig}</article>`;
}

function renderAll() {
  const list = $('#vList');
  list.querySelectorAll('.vseg').forEach(n => n.remove());
  list.insertAdjacentHTML('beforeend', segs.map(segHtml).join(''));
  $('#vWaiting').classList.toggle('hidden', segs.length > 0);
  scrollEnd();
  renderBar();
}

function renderOne(s) {
  const el = document.querySelector(`.vseg[data-id="${CSS.escape(s.id)}"]`);
  const html = segHtml(s);
  if (el) el.outerHTML = html; else $('#vList').insertAdjacentHTML('beforeend', html);
  $('#vWaiting').classList.add('hidden');
  scrollEnd();
  renderBar();
}

/* ------------------------------------------------ caption bar (desktop pop-up) */
function renderBar() {
  const last = segs[segs.length - 1];
  BAR_LANGS.forEach((c, i) => {
    const el = bar.rows[c];
    let html, cls = 'cap-txt';
    if (!last) {
      html = i === 0 ? `<span class="cap-wait">${esc(relayMsg || t('waiting'))}</span>` : '';
    } else if (available && !available.includes(c)) {
      html = '<span class="cap-wait">—</span>';
    } else {
      const txt = last.tr?.[c] || (last.src === c ? last.text : '');
      html = txt ? esc(txt) : '<span class="typing"><i></i><i></i><i></i></span>';
      if (!last.final) cls += ' interim';
    }
    el.className = cls;
    el.innerHTML = html;
    // One line only: when the sentence is longer than the line, show its newest words.
    const line = el.parentElement;
    line.classList.toggle('tail', el.scrollWidth > line.clientWidth + 1);
  });
}

let pipWin = null;
async function openPopup() {
  // Best: Document Picture-in-Picture (Chrome / Edge 116+): a small always-on-top window.
  if (CAN_PIP) {
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({ width: Math.min(1100, screen.availWidth - 40), height: 168 });
      for (const n of document.head.querySelectorAll('link[rel=stylesheet], style')) {
        const c = n.cloneNode(true);
        if (n.href) c.href = n.href; // absolute URL, the pop-up has no base URL
        pipWin.document.head.appendChild(c);
      }
      pipWin.document.title = 'Live Translation';
      pipWin.document.body.className = 'bar-only ' + (P.theme === 'light' ? 'theme-light' : 'theme-dark');
      pipWin.document.body.append(bar.root);
      $('#vStatus').textContent = 'กำลังแสดงคำแปลในหน้าต่างลอย (Pop-up)';
      pipWin.addEventListener('pagehide', () => {
        document.body.append(bar.root);
        pipWin = null;
        $('#vStatus').textContent = '';
      });
      renderBar();
      return;
    } catch (e) { console.warn('Picture-in-Picture not available', e); }
  }
  // No new windows: on browsers without Picture-in-Picture the captions stay on this page.
  $('#vStatus').textContent = 'เบราว์เซอร์นี้เปิดหน้าต่างลอยไม่ได้ ใช้ Chrome หรือ Edge บนคอมพิวเตอร์';
}

function scrollEnd() {
  if (follow) window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
}

/* ------------------------------------------------ speech */
const spoken = new Set();
function speak(s) {
  if (!P.speak || !s.final || spoken.has(s.id)) return;
  const text = s.tr && s.tr[P.lang];
  if (!text) return;
  spoken.add(s.id);
  const u = new SpeechSynthesisUtterance(text);
  const tag = byCode[P.lang].tts;
  u.lang = tag;
  const v = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(tag));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

/* ------------------------------------------------ messages */
// Safety net: if the same sentence arrives again under a new id (several listening tabs,
// a browser that repeats results), keep it on the line it is already on.
const DUP_MS = 6000;
const alias = new Map();
const norm = (t) => (t || '').toLowerCase().replace(/[\s.,!?;:'"()\-…、。，！？]/g, '');
const related = (a, b) => !!a && !!b && (a === b || a.startsWith(b) || b.startsWith(a));

function addSeg(seg) {
  const s = { ...seg, tr: { ...(seg.tr || {}) }, at: Date.now() };
  segMap.set(s.id, s);
  segs.push(s);
  // Live only: keep just the most recent lines in memory and on screen.
  while (segs.length > MAX_KEEP) {
    const old = segs.shift();
    segMap.delete(old.id); spoken.delete(old.id);
    for (const [k, v] of alias) if (v === old.id) alias.delete(k);
    document.querySelector(`.vseg[data-id="${CSS.escape(old.id)}"]`)?.remove();
  }
  return s;
}

function upsert(seg) {
  let s = segMap.get(seg.id);
  if (s) {
    Object.assign(s, { src: seg.src, text: seg.text, final: seg.final || s.final, at: Date.now() });
    s.tr = { ...s.tr, ...(seg.tr || {}) };
    return s;
  }
  const target = alias.has(seg.id) ? segMap.get(alias.get(seg.id)) : null;
  if (target) {
    const a = norm(target.text), b = norm(seg.text);
    if (!related(a, b)) { alias.delete(seg.id); return addSeg(seg); } // it became a new sentence
    if (b.length >= a.length) {
      Object.assign(target, { text: seg.text, final: seg.final || target.final, at: Date.now() });
      target.tr = { ...target.tr, ...(seg.tr || {}) };
    }
    return target;
  }
  const last = segs[segs.length - 1];
  if (last && last.src === seg.src && Date.now() - last.at < DUP_MS && related(norm(last.text), norm(seg.text))) {
    alias.set(seg.id, last.id);
    return upsert(seg);
  }
  return addSeg(seg);
}

function onMessage(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'meta' && Array.isArray(m.langs)) { available = m.langs; return; }
  if (m.t === 'clear') { segs.length = 0; segMap.clear(); alias.clear(); renderAll(); return; }
  if (m.t === 'seg' && m.seg) {
    const s = upsert(m.seg);
    renderOne(s);
    speak(s);
  }
}

/* ------------------------------------------------ boot */
function boot() {
  applyUi();
  $('#vLangBtn').onclick = showPicker;
  $('#vOrig').onclick = () => { P.orig = !P.orig; save(); applyUi(); renderAll(); };
  $('#vSpeak').onclick = () => {
    P.speak = !P.speak; save(); applyUi();
    if (P.speak) {
      // iOS needs a user gesture to unlock speech
      speechSynthesis.speak(new SpeechSynthesisUtterance(''));
      const tag = byCode[P.lang]?.tts;
      setTimeout(() => {
        if (!speechSynthesis.getVoices().some(v => v.lang.toLowerCase().startsWith(tag))) {
          $('#vStatus').textContent = t('novoice');
        }
      }, 500);
    } else speechSynthesis.cancel();
  };
  if (BAR) document.body.classList.add('bar-only');
  else if (CAN_PIP && matchMedia('(min-width: 700px)').matches) $('#vPop').classList.remove('hidden');
  $('#vPop').onclick = openPopup;
  $('#vTheme').onclick = () => { P.theme = P.theme === 'light' ? 'dark' : 'light'; save(); applyUi(); };
  $('#vSmaller').onclick = () => { P.size = Math.max(16, P.size - 2); save(); applyUi(); };
  $('#vBigger').onclick = () => { P.size = Math.min(56, P.size + 2); save(); applyUi(); };
  $('#vLatest').onclick = () => { follow = true; $('#vLatest').classList.add('hidden'); scrollEnd(); };
  window.addEventListener('scroll', () => {
    const atEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 80;
    follow = atEnd;
    $('#vLatest').classList.toggle('hidden', atEnd);
  }, { passive: true });

  if (!P.lang && !BAR) {
    const nav = (navigator.language || 'en').slice(0, 2).toLowerCase();
    P.lang = byCode[nav] ? nav : '';
    showPicker();
  }

  try {
    createViewerRelay(new URLSearchParams(location.search), {
      onMessage,
      onStatus: (msg, level) => {
        $('#vDot').className = 'sdot ' + level;
        bar.dot.className = 'sdot cap-dot ' + level;
        $('#vStatus').textContent = level === 'ok' ? '' : msg;
        relayMsg = level === 'ok' ? '' : msg;
        $('#vWaiting').textContent = relayMsg || t('waiting');
        renderBar();
      },
    });
  } catch (e) {
    $('#vDot').className = 'sdot error';
    $('#vStatus').textContent = e.message;
  }
}
boot();

window.addEventListener('pagehide', () => { segs.length = 0; segMap.clear(); });
