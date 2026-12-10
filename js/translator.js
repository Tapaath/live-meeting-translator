// Text translation for "Free mode" (Browser speech recognition).
// Providers:
//   google  - Google Translate public web endpoint. No key, free, unofficial (may be rate-limited).
//   azure   - Azure AI Translator (F0 free tier available). One request returns every target language.
import { byCode } from './langs.js?v=20261210a';
import { api } from './server.js?v=20261210a';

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
      : await google(text, src, need, signal);
  return Object.assign(result, res);
}
