// HTTP endpoints (Azure Functions v4 programming model), served under /api by Azure Static Web Apps.
const { app } = require('@azure/functions');
const lib = require('../lib');

const json = (status, body) => ({ status, jsonBody: body, headers: { 'Cache-Control': 'no-store' } });
const pinOk = (req) => lib.checkPin((h) => req.headers.get(h));

async function guard(fn) {
  try { return await fn(); }
  catch (e) { return json(e.status || 500, { error: e.message }); }
}

// GET /api/config : what the company server offers (no secrets)
app.http('config', {
  methods: ['GET'], authLevel: 'anonymous', route: 'config',
  handler: async () => json(200, lib.config()),
});

// GET /api/speech-token : 10-minute Speech token for the host page (PIN)
app.http('speechToken', {
  methods: ['GET'], authLevel: 'anonymous', route: 'speech-token',
  handler: (req) => guard(async () => {
    if (!lib.config().speech) return json(404, { error: 'Speech not configured' });
    if (!pinOk(req)) return json(401, { error: 'bad pin' });
    return json(200, await lib.speechToken());
  }),
});

// GET /api/pubsub?role=host|viewer&room=ABC123 : Web PubSub client URL (host needs PIN)
app.http('pubsub', {
  methods: ['GET'], authLevel: 'anonymous', route: 'pubsub',
  handler: (req) => guard(async () => {
    if (!lib.config().pubsub) return json(404, { error: 'Web PubSub not configured' });
    const role = req.query.get('role') === 'host' ? 'host' : 'viewer';
    if (role === 'host' && !pinOk(req)) return json(401, { error: 'bad pin' });
    return json(200, lib.pubsubUrl(role, req.query.get('room')));
  }),
});

// POST /api/translate {text, from, to[]} : Azure Translator proxy for free mode (PIN)
app.http('translate', {
  methods: ['POST'], authLevel: 'anonymous', route: 'translate',
  handler: (req) => guard(async () => {
    if (!lib.config().translator) return json(404, { error: 'Translator not configured' });
    if (!pinOk(req)) return json(401, { error: 'bad pin' });
    return json(200, await lib.translate(await req.json()));
  }),
});
