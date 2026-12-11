// Text translation for "Free mode" (Browser speech recognition).
// Providers:
//   google  - Google Translate public web endpoint. No key, free, unofficial (may be rate-limited).
//   azure   - Azure AI Translator (F0 free tier available). One request returns every target language.
//   local   - the browser's built-in, on-device translator (Chrome 138+ / Edge): fast, no limits,
//             nothing leaves the computer. Languages it lacks fall back to Google.
import { byCode } from './langs.js?v=20261211b';
import { api } from './server.js?v=20261211b';

async function googleOne(text, src, tgt, signal) {
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t'
    + `&sl=${encodeURIComponent(src ? byCode[src].google : 'auto')}`
    + `&tl=${encodeURIComponent(byCode[tgt].google)}`
    + `&q=${encodeURIComponent(text)}`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`Google translate HTTP ${r.status}`);
  const j = await r.json();
  return (j[0] || []).map(p => p[0]).join('');
}

async function google(text, src, targets, signal) {
  const out = {};
  await Promise.all(targets.map(async t => {
    try { out[t] = await googleOne(text, src, t, signal); }
    catch (e) { if (e.name !== 'AbortError') out[t] = null; }
  }));
  return out;
}

/* ---------------- on-device (Translator API) ---------------- */
const LOCAL = { tr: {}, state: {} };
export const localSupported = () => typeof self !== 'undefined' && 'Translator' in self;

function makePair(a, b, onProgress) {
  const k = `${a}>${b}`;
  if (LOCAL.tr[k] || LOCAL.state[k] === 'pending') return null;
  LOCAL.state[k] = 'pending';
  let p;
  // create() is called straight from the Start click: the first use downloads the language model.
  try {
    p = self.Translator.create({ sourceLanguage: a, targetLanguage: b, monitor(m) {
      m.addEventListener('downloadprogress', e => { LOCAL.state[k] = 'downloading ' + Math.round((e.loaded || 0) * 100) + '%'; onProgress && onProgress(); });
    } });
  } catch (e) { p = Promise.reject(e); }
  return p.then(t => { LOCAL.tr[k] = t; LOCAL.state[k] = 'ready'; },
                () => { LOCAL.state[k] = 'unavailable'; })
    .finally(() => onProgress && onProgress());
}

/** Prepare every pair needed for `sources` -> `targets` (direct, and through English). Call from a click. */
export function prepareLocal(sources, targets, onProgress) {
  if (!localSupported()) return Promise.resolve();
  const jobs = [];
  const want = new Set();
  for (const a of sources) for (const b of targets) {
    if (a === b) continue;
    want.add(`${a}>${b}`);
    if (a !== 'en' && b !== 'en') { want.add(`${a}>en`); want.add(`en>${b}`); }
  }
  for (const k of want) { const [a, b] = k.split('>'); const j = makePair(a, b, onProgress); if (j) jobs.push(j); }
  return Promise.all(jobs);
}

/** Which targets the on-device translator can serve for `src` right now. */
export function localReady(src, targets) {
  return targets.filter(t => t === src || LOCAL.tr[`${src}>${t}`] || (LOCAL.tr[`${src}>en`] && LOCAL.tr[`en>${t}`]));
}

async function localOne(text, src, tgt) {
  const d = LOCAL.tr[`${src}>${tgt}`];
  if (d) return d.translate(text);
  const a = LOCAL.tr[`${src}>en`], b = LOCAL.tr[`en>${tgt}`];
  if (src !== 'en' && tgt !== 'en' && a && b) return b.translate(await a.translate(text));
  return null;
}

async function local(text, src, targets, signal) {
  const out = {}, miss = [];
  await Promise.all(targets.map(async t => {
    try { const o = await localOne(text, src, t); if (o) out[t] = o; else miss.push(t); }
    catch { miss.push(t); }
  }));
  if (miss.length) Object.assign(out, await google(text, src, miss, signal));
  return out;
}

async function azure(text, src, targets, cfg, signal) {
  const base = (cfg.endpoint || 'https://api.cognitive.microsofttranslator.com').replace(/\/$/, '');
  const params = new URLSearchParams({ 'api-version': '3.0' });
  if (src) params.append('from', byCode[src].azure);
  targets.forEach(t => params.append('to', byCode[t].azure));
  const headers = { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': cfg.key };
  if (cfg.region) headers['Ocp-Apim-Subscription-Region'] = cfg.region;
  const r = await fetch(`${base}/translate?${params}`, {
    method: 'POST', headers, body: JSON.stringify([{ Text: text }]), signal,
  });
  if (!r.ok) throw new Error(`Azure Translator HTTP ${r.status}: ${await r.text()}`);
  const j = await r.json();
  const out = {};
  for (const tr of j[0].translations) {
    const code = targets.find(t => byCode[t].azure.toLowerCase() === tr.to.toLowerCase());
    if (code) out[code] = tr.text;
  }
  return out;
}

// Company server: /api/translate holds the Translator key.
async function server(text, src, targets, cfg) {
  const j = await api('translate', { pin: cfg.pin, method: 'POST',
    body: { text, from: src ? byCode[src].azure : null, to: targets.map(t => byCode[t].azure) } });
  const out = {};
  for (const tr of j.translations || []) {
    const code = targets.find(t => byCode[t].azure.toLowerCase() === String(tr.to).toLowerCase());
    if (code) out[code] = tr.text;
  }
  return out;
}

/**
 * Translate `text` (spoken in `src`) into every language in `targets`.
 * The source language itself is returned untouched.
 */
export async function translateAll(text, src, targets, settings, signal) {
  const need = targets.filter(t => t !== src);
  const result = { [src]: text };
  if (!text.trim() || need.length === 0) return result;
  const res = settings.translator === 'server'
    ? await server(text, src, need, { pin: settings.pin })
    : settings.translator === 'azure'
      ? await azure(text, src, need, settings.azureTranslator || {}, signal)
      : settings.translator === 'local'
        ? await local(text, src, need, signal)
        : await google(text, src, need, signal);
  return Object.assign(result, res);
}
