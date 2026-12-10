// Free mode: the browser's built-in speech recognition (Chrome / Edge).
// Listens to the default microphone only, one language at a time.
import { byCode } from './langs.js?v=20261210b';

// Some browsers (Edge, Chrome on Android) send the same sentence several times,
// or each time with everything said so far. Treat those as one line.
const DUP_WINDOW_MS = 6000;
const norm = (t) => (t || '').toLowerCase().replace(/[\s.,!?;:'"()\-…、。，！？]/g, '');
/** Append b to a, unless b already contains a (cumulative result) or a already contains b. */
function joinText(a, b) {
  const na = norm(a), nb = norm(b);
  if (!na) return b;
  if (!nb) return a;
  if (nb.startsWith(na)) return b;
  if (na.endsWith(nb) || na.startsWith(nb)) return a;
  return a + b;
}

export function webSpeechSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export class WebSpeechEngine {
  /** @param {{lang:string, onInterim:Function, onFinal:Function, onStatus:Function}} o */
  constructor(o) {
    this.o = o;
    this.lang = o.lang || 'th';
    this.running = false;
    this.rec = null;
    this.segId = null;
    this.lastInterim = '';
    this.lastFinal = null;
  }

  /** The previous line, if `text` is a repeat or an extension of it (within a few seconds). */
  _dupOf(text) {
    const lf = this.lastFinal;
    if (!lf || Date.now() - lf.at > DUP_WINDOW_MS) return null;
    const n = norm(text);
    if (!n) return null;
    return (n === lf.norm || n.startsWith(lf.norm) || lf.norm.startsWith(n)) ? lf : null;
  }

  _final(raw) {
    const text = (raw || '').trim();
    if (!text) return;
    const dup = this._dupOf(text);
    let id, out = text;
    if (dup) {
      id = dup.id;
      if (norm(text).length < dup.norm.length) out = dup.text; // keep the longer version
      if (out === dup.text && this.segId !== dup.id) { this.segId = null; this.lastInterim = ''; dup.at = Date.now(); return; }
    } else {
      id = this.segId || this._newId();
    }
    this.segId = null;
    this.lastInterim = '';
    this.lastFinal = { id, text: out, norm: norm(out), at: Date.now() };
    this.o.onFinal({ id, src: this.lang, text: out });
  }

  _newId() { return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  _create() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.__n = (this.__n = (this.__n || 0) + 1);
    rec.lang = byCode[this.lang].speech;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      if (this.o.onRaw) {
        const parts = [];
        for (let i = 0; i < e.results.length; i++) parts.push(`${i}${e.results[i].isFinal ? 'F' : 'i'}:"${e.results[i][0].transcript}"`);
        this.o.onRaw(`rec#${rec.__n} idx=${e.resultIndex} ` + parts.join(' | '));
      }
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const txt = r[0].transcript;
        if (r.isFinal) this._final(txt);
        else interim = joinText(interim, txt);
      }
      interim = interim.trim();
      if (!interim || interim === this.lastInterim) return;
      // Edge / Android resend what was already said: keep it on the same line, never a new one.
      const dup = this._dupOf(interim);
      if (dup) {
        if (norm(interim).length <= dup.norm.length) return; // pure echo of the last line
        this.segId = dup.id;
      }
      if (!this.segId) this.segId = this._newId();
      this.lastInterim = interim;
      this.o.onInterim({ id: this.segId, src: this.lang, text: interim });
    };

    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.running = false;
        this.o.onStatus('ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน (Microphone permission denied)', 'error');
        return;
      }
      this.o.onStatus(`Speech recognition: ${e.error}`, 'warn');
    };

    // Chrome ends the session after silence / ~60 s. Restart while we are running.
    rec.onend = () => {
      this.o.onRaw && this.o.onRaw(`rec#${rec.__n} end`);
      // Flush a dangling interim as final so it is not lost.
      if (this.segId && this.lastInterim.trim()) this._final(this.lastInterim);
      this.segId = null; this.lastInterim = '';
      if (this.running) setTimeout(() => { try { this.rec && this.rec.start(); } catch {} }, 250);
    };
    return rec;
  }

  async start() {
    if (!webSpeechSupported()) throw new Error('เบราว์เซอร์นี้ไม่รองรับ Speech Recognition กรุณาใช้ Google Chrome หรือ Microsoft Edge');
    this.running = true;
    this.rec = this._create();
    this.rec.start();
    this.o.onStatus(`กำลังฟัง (Listening): ${byCode[this.lang].native}`, 'ok');
  }

  setLang(lang) {
    if (lang === this.lang) return;
    if (this.segId && this.lastInterim.trim()) this._final(this.lastInterim);
    this.segId = null; this.lastInterim = ''; this.lastFinal = null;
    this.lang = lang;
    if (!this.running) return;
    const old = this.rec;
    this.rec = this._create();
    old.onend = null; old.onresult = null; old.onerror = null;
    try { old.abort(); } catch {}
    setTimeout(() => { try { this.rec.start(); } catch {} }, 200);
    this.o.onStatus(`กำลังฟัง (Listening): ${byCode[lang].native}`, 'ok');
  }

  stop() {
    this.running = false;
    if (this.rec) { try { this.rec.stop(); } catch {} }
    this.rec = null;
  }
}
