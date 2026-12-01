// Free mode: the browser's built-in speech recognition (Chrome / Edge).
// Listens to the default microphone only, one language at a time.
import { byCode } from './langs.js';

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
  }

  _newId() { return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  _create() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = byCode[this.lang].speech;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const txt = r[0].transcript;
        if (r.isFinal) {
          const id = this.segId || this._newId();
          this.segId = null;
          this.lastInterim = '';
          if (txt.trim()) this.o.onFinal({ id, src: this.lang, text: txt.trim() });
        } else {
          interim += txt;
        }
      }
      if (interim.trim() && interim !== this.lastInterim) {
        if (!this.segId) this.segId = this._newId();
        this.lastInterim = interim;
        this.o.onInterim({ id: this.segId, src: this.lang, text: interim.trim() });
      }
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
      // Flush a dangling interim as final so it is not lost.
      if (this.segId && this.lastInterim.trim()) {
        this.o.onFinal({ id: this.segId, src: this.lang, text: this.lastInterim.trim() });
        this.segId = null; this.lastInterim = '';
      }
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
    if (this.segId && this.lastInterim.trim()) {
      this.o.onFinal({ id: this.segId, src: this.lang, text: this.lastInterim.trim() });
    }
    this.segId = null; this.lastInterim = '';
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
