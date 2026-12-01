// Shared logic for the token service. Keys are read from environment variables
// (Azure Static Web Apps > Settings > Environment variables) and never sent to the browser.
const crypto = require('crypto');

const env = (n) => (process.env[n] || '').trim();
const ROOM_RE = /^[A-Z0-9]{4,12}$/;
const HUB = () => (env('PUBSUB_HUB') || 'livetranslate').replace(/[^A-Za-z0-9_]/g, '');

function config() {
  return {
    app: 'lmt',
    speech: !!(env('SPEECH_KEY') && env('SPEECH_REGION')),
    translator: !!env('TRANSLATOR_KEY'),
    pubsub: !!env('PUBSUB_CONNECTION_STRING'),
    pinRequired: !!env('HOST_PIN'),
  };
}

/** Constant-time PIN check. No HOST_PIN configured = open (not recommended). */
function checkPin(getHeader) {
  const pin = env('HOST_PIN');
  if (!pin) return true;
  const a = Buffer.from(String(getHeader('x-host-pin') || ''));
  const b = Buffer.from(pin);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** 10-minute Azure Speech authorization token. */
async function speechToken() {
  const region = env('SPEECH_REGION');
  const r = await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
    method: 'POST', headers: { 'Ocp-Apim-Subscription-Key': env('SPEECH_KEY'), 'Content-Length': '0' },
  });
  if (!r.ok) throw new Error(`Speech token HTTP ${r.status}`);
  return { token: await r.text(), region };
}

function parseConnectionString(cs) {
  const parts = Object.fromEntries(cs.split(';').filter(Boolean).map(p => {
    const i = p.indexOf('=');
    return [p.slice(0, i).trim().toLowerCase(), p.slice(i + 1).trim()];
  }));
  if (!parts.endpoint || !parts.accesskey) throw new Error('PUBSUB_CONNECTION_STRING is invalid');
  return { endpoint: parts.endpoint.replace(/\/$/, ''), key: parts.accesskey };
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function signJwt(payload, secret) {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest());
  return `${head}.${body}.${sig}`;
}

/**
 * Web PubSub client URL.
 * host   : may send captions to the room and listen for "hello" requests (PIN protected)
 * viewer : may only join the room (read-only) and ask the host for recent history
 */
function pubsubUrl(role, room) {
  if (!ROOM_RE.test(room || '')) throw Object.assign(new Error('invalid room'), { status: 400 });
  const { endpoint, key } = parseConnectionString(env('PUBSUB_CONNECTION_STRING'));
  const ctl = `${room}-ctl`;
  const roles = role === 'host'
    ? [`webpubsub.sendToGroup.${room}`, `webpubsub.joinLeaveGroup.${ctl}`]
    : [`webpubsub.joinLeaveGroup.${room}`, `webpubsub.sendToGroup.${ctl}`];
  const now = Math.floor(Date.now() / 1000);
  const aud = `${endpoint}/client/hubs/${HUB()}`;
  const token = signJwt({ aud, iat: now, exp: now + (role === 'host' ? 12 : 4) * 3600, role: roles, sub: role }, key);
  return { url: `${aud.replace(/^http/, 'ws')}?access_token=${encodeURIComponent(token)}` };
}

/** Proxy to Azure AI Translator. body = { text, from, to: [...] } */
async function translate(body) {
  const text = String(body && body.text || '').slice(0, 5000);
  const to = Array.isArray(body && body.to) ? body.to.filter(t => /^[a-zA-Z-]{2,10}$/.test(t)).slice(0, 10) : [];
  if (!text || !to.length) return { translations: [] };
  const params = new URLSearchParams({ 'api-version': '3.0' });
  if (body.from && /^[a-zA-Z-]{2,10}$/.test(body.from)) params.append('from', body.from);
  to.forEach(t => params.append('to', t));
  const headers = { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': env('TRANSLATOR_KEY') };
  if (env('TRANSLATOR_REGION')) headers['Ocp-Apim-Subscription-Region'] = env('TRANSLATOR_REGION');
  const r = await fetch(`https://api.cognitive.microsofttranslator.com/translate?${params}`, {
    method: 'POST', headers, body: JSON.stringify([{ Text: text }]),
  });
  if (!r.ok) throw new Error(`Translator HTTP ${r.status}`);
  const j = await r.json();
  return { translations: j[0].translations };
}

module.exports = { config, checkPin, speechToken, pubsubUrl, translate, signJwt };
