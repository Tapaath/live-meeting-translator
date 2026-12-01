// Azure mode: Azure AI Speech "speech translation".
// - Auto-detects Thai / English continuously (people can switch language mid-meeting)
// - Translates into all target languages in one stream
// - Accepts microphone, meeting (tab / screen) audio, or both mixed
import { byCode, toInternal } from './langs.js';
import { openAudio } from './audio.js';

export class AzureSpeechEngine {
  /**
   * @param {{key:string, region:string, sourceMode:'auto'|'th'|'en', targets:string[],
   *   audioSource:'mic'|'meeting'|'mix', deviceId?:string, phrases?:string[],
   *   onInterim:Function, onFinal:Function, onStatus:Function, onLevel?:Function}} o
   */
  constructor(o) {
    this.o = o;
    this.rec = null;
    this.audio = null;
    this.push = null;
    this.segId = null;
    this.lastLang = o.sourceMode === 'auto' ? 'th' : o.sourceMode;
  }

  _newId() { return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  _translations(result, src, text) {
    const tr = { [src]: text };
    const map = result.translations;
    if (map) {
      for (const t of this.o.targets) {
        if (t === src) continue;
        const v = map.get(byCode[t].azure);
        if (v != null) tr[t] = v;
      }
    }
    return tr;
  }

  _detect(result) {
    let lang = result.language;
    if (!lang) {
      try { lang = result.properties.getProperty(SpeechSDK.PropertyId.SpeechServiceConnection_AutoDetectSourceLanguageResult); } catch {}
    }
    const code = toInternal(lang);
    if (code && byCode[code]) this.lastLang = code;
    return this.lastLang;
  }

  async start() {
    const sdk = window.SpeechSDK;
    if (!sdk) throw new Error('Azure Speech SDK โหลดไม่สำเร็จ');
    const { key, region, getToken } = this.o;
    if (!getToken && (!key || !region)) throw new Error('กรุณาใส่ Azure Speech Key และ Region ในหน้าตั้งค่า');
    // Token mode (company server): fetch a 10-minute token first so a bad PIN fails fast.
    const tok = getToken ? await getToken() : null;

    // 1) Audio
    const format = sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1);
    this.push = sdk.AudioInputStream.createPushStream(format);
    this.audio = await openAudio(this.o.audioSource, {
      deviceId: this.o.deviceId,
      onLevel: this.o.onLevel,
      onPcm16: (buf) => { try { this.push && this.push.write(buf); } catch {} },
      onEnded: () => this.o.onStatus('แหล่งเสียงถูกปิด (Audio source ended)', 'warn'),
    });
    const audioConfig = sdk.AudioConfig.fromStreamInput(this.push);

    // 2) Speech translation config
    const auto = this.o.sourceMode === 'auto';
    let cfg;
    if (tok) {
      cfg = sdk.SpeechTranslationConfig.fromAuthorizationToken(tok.token, tok.region);
    } else if (auto) {
      // The v2 universal endpoint supports continuous language identification.
      cfg = sdk.SpeechTranslationConfig.fromEndpoint(
        new URL(`wss://${region}.stt.speech.microsoft.com/speech/universal/v2`), key);
    } else {
      cfg = sdk.SpeechTranslationConfig.fromSubscription(key, region);
    }
    [...new Set(this.o.targets.map(t => byCode[t].azure))].forEach(t => cfg.addTargetLanguage(t));
    cfg.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, '700');
    let rec;
    if (auto) {
      cfg.setProperty(sdk.PropertyId.SpeechServiceConnection_LanguageIdMode, 'Continuous');
      rec = sdk.TranslationRecognizer.FromConfig(cfg,
        sdk.AutoDetectSourceLanguageConfig.fromLanguages(['th-TH', 'en-US']), audioConfig);
    } else {
      cfg.speechRecognitionLanguage = byCode[this.o.sourceMode].speech;
      rec = new sdk.TranslationRecognizer(cfg, audioConfig);
    }

    // Tokens expire after 10 minutes: refresh every 8.
    if (getToken) {
      this.refresh = setInterval(async () => {
        try { const t = await getToken(); if (this.rec) this.rec.authorizationToken = t.token; }
        catch (e) { this.o.onStatus('ต่ออายุ token ไม่สำเร็จ: ' + e.message, 'warn'); }
      }, 8 * 60 * 1000);
    }

    // Custom vocabulary (company names, product names, people)
    if (this.o.phrases && this.o.phrases.length) {
      try {
        const pl = sdk.PhraseListGrammar.fromRecognizer(rec);
        this.o.phrases.forEach(p => pl.addPhrase(p));
      } catch (e) { console.warn('Phrase list not applied', e); }
    }

    rec.recognizing = (_s, e) => {
      const text = (e.result.text || '').trim();
      if (!text) return;
      if (!this.segId) this.segId = this._newId();
      const src = this._detect(e.result);
      this.o.onInterim({ id: this.segId, src, text, tr: this._translations(e.result, src, text) });
    };

    rec.recognized = (_s, e) => {
      if (e.result.reason !== sdk.ResultReason.TranslatedSpeech && e.result.reason !== sdk.ResultReason.RecognizedSpeech) return;
      const text = (e.result.text || '').trim();
      const id = this.segId || this._newId();
      this.segId = null;
      if (!text) return;
      const src = this._detect(e.result);
      this.o.onFinal({ id, src, text, tr: this._translations(e.result, src, text) });
    };

    rec.canceled = (_s, e) => {
      if (e.reason === sdk.CancellationReason.Error) {
        const msg = `Azure error (${e.errorCode}): ${e.errorDetails}`;
        if (this.o.onFatal) this.o.onFatal(msg); else this.o.onStatus(msg, 'error');
      }
    };
    rec.sessionStarted = () => this.o.onStatus('เชื่อมต่อ Azure Speech แล้ว กำลังฟัง (Listening)', 'ok');
    rec.sessionStopped = () => this.o.onStatus('Azure session stopped', 'warn');

    this.rec = rec;
    await new Promise((res, rej) => rec.startContinuousRecognitionAsync(res, rej));
  }

  async stop() {
    clearInterval(this.refresh);
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      await new Promise(res => rec.stopContinuousRecognitionAsync(res, res));
      try { rec.close(); } catch {}
    }
    if (this.push) { try { this.push.close(); } catch {} this.push = null; }
    if (this.audio) { this.audio.close(); this.audio = null; }
  }
}
