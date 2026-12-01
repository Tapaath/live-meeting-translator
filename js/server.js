// Company server mode (Azure Static Web Apps + Azure Functions in /api).
// When the site is hosted on Azure Static Web Apps with the /api functions, the keys live
// in the server's environment variables and the browser only receives short-lived tokens.
// On GitHub Pages (no /api) detectServer() returns null and the app falls back to keys
// entered in the browser.

let info = null;

export async function detectServer() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(new URL('api/config', location.href), { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || j.app !== 'lmt') return null;
    info = j;
    return j;
  } catch { return null; }
}

export const serverInfo = () => info;

export async function api(path, { pin, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (pin) headers['x-host-pin'] = pin;
  const r = await fetch(new URL('api/' + path, location.href), {
    method, headers, cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) throw new Error('PIN ผู้จัดประชุมไม่ถูกต้อง (ตั้งค่า > Server บริษัท)');
  if (!r.ok) throw new Error(`Server ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
