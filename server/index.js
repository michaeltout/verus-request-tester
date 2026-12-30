const fs = require('fs');
const http = require('http');
const path = require('path');

const chain = require('./chain');
const {HOST, PORT, PUBLIC_DIR, RPC_URL, RPC_USER, RPC_PASSWORD} = require('./config');
const daemon = require('./daemon');
const giftcards = require('./giftcards');
const invoices = require('./invoices');
const mobileCheck = require('./mobileCheck');
const provisioning = require('./provisioning');
const requests = require('./requests');
const responses = require('./responses');
const store = require('./store');
const {errorMessage, isLoopbackHost, parseAmount, readBody} = require('./util');

const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
};

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self'",
  "script-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const httpError = (status, message) => Object.assign(new Error(message), {status});

const send = (res, status, body, type = 'application/json; charset=utf-8', extra = {}) => {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    ...extra,
  });
  res.end(body);
};

const json = (res, status, value) =>
  send(res, status, JSON.stringify(value, (key, item) => (typeof item === 'bigint' ? item.toString() : item)));

const escapeHtml = text =>
  String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);

const page = (res, status, title, message, link) =>
  send(
    res,
    status,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/styles.css"></head><body class="notice-page"><main class="notice"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${link ? `<p><a class="button" href="${escapeHtml(link)}">Open Verus Request Tester</a></p>` : ''}</main></body></html>`,
    'text/html; charset=utf-8',
    {'content-security-policy': CSP}
  );

// The UI and its API answer only on loopback, to same-origin callers. Callbacks from wallets,
// and from a public tunnel, are served on any host.
const assertLocalApi = (req, {mutating}) => {
  if (!isLoopbackHost(req.headers.host)) throw httpError(403, 'The tester’s API is only available on 127.0.0.1.');
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host}`) throw httpError(403, 'Cross-origin request refused.');
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') throw httpError(403, 'Cross-site request refused.');
  if (mutating && !String(req.headers['content-type'] || '').startsWith('application/json')) {
    throw httpError(415, 'Send JSON.');
  }
};

const readJson = async req => {
  const body = await readBody(req, 256 * 1024);
  if (body.length === 0) return {};
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw httpError(400, 'The request body is not valid JSON.');
  }
};

const normalizePublicUrl = value => {
  const text = String(value || '').trim();
  if (!text) return '';
  let url;
  try {
    url = new URL(text);
  } catch {
    throw httpError(400, 'Enter a full address, such as https://example.trycloudflare.com.');
  }
  if (url.protocol !== 'https:') throw httpError(400, 'The public URL must use HTTPS: Desktop only calls HTTPS webhooks.');
  if (url.username || url.password || url.search || url.hash) {
    throw httpError(400, 'The public URL cannot contain credentials, a query or a fragment.');
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
};

const publicIdentity = id => ({
  address: id.address,
  display: id.display,
  status: id.status,
  canSign: id.canSign,
  singleSig: id.singleSig,
  privateAddress: id.privateAddress,
  isRoot: id.isRoot,
});

const summary = record => ({
  id: record.id,
  type: record.type,
  title: record.title,
  format: record.format,
  createdAt: record.createdAt,
  status: record.status,
  signerName: record.signerName || null,
  responses: (record.responses || []).length,
  verdict: record.responses?.[0]?.verdict || null,
});

const publicRecord = record => ({
  ...record,
  provisioning: record.provisioning
    ? {
        mode: record.provisioning.mode,
        parent: record.provisioning.parent,
        webhook: record.provisioning.webhook,
        events: record.provisioning.events || [],
        decisions: provisioning.summary(record),
      }
    : undefined,
});

const getRecordOr404 = id => {
  const record = store.getRecord(id);
  if (!record) throw httpError(404, 'No request with this ID.');
  return record;
};

const status = async query => {
  try {
    const [chainInfo, identities, reply] = await Promise.all([
      chain.getChain(),
      chain.getIdentities({force: query.get('refresh') === '1'}),
      chain.getReplyKeys(),
    ]);
    let balance = null;
    try {
      balance = (await daemon.call('getwalletinfo')).balance;
    } catch {
      balance = null;
    }
    return {
      ok: true,
      chain: chainInfo,
      balance,
      identities: identities.map(publicIdentity),
      replyAddress: reply.address,
      publicUrl: store.settings().publicUrl || '',
      mobileCheck: mobileCheck.enabled(),
      rpcUrl: RPC_URL,
      localBase: `http://127.0.0.1:${PORT}`,
    };
  } catch (error) {
    return {ok: false, error: errorMessage(error), rpcUrl: RPC_URL, publicUrl: store.settings().publicUrl || ''};
  }
};

const api = async (req, res, url) => {
  const parts = url.pathname.split('/').filter(Boolean).slice(1);
  const method = req.method;
  assertLocalApi(req, {mutating: method !== 'GET'});

  if (method === 'GET' && parts[0] === 'status') return json(res, 200, await status(url.searchParams));
  if (method === 'GET' && parts[0] === 'catalog') return json(res, 200, await requests.catalog());

  if (parts[0] === 'settings' && method === 'POST') {
    const body = await readJson(req);
    const settings = store.updateSettings({publicUrl: normalizePublicUrl(body.publicUrl)});
    return json(res, 200, {settings});
  }

  if (parts[0] === 'requests') {
    if (parts.length === 1 && method === 'GET') return json(res, 200, {requests: store.listRecords().map(summary)});
    if (parts.length === 1 && method === 'POST') {
      const body = await readJson(req);
      const record = await requests.createRequest(String(body.type || ''), body.options);
      return json(res, 201, {request: publicRecord(record)});
    }
    const record = getRecordOr404(parts[1]);
    if (parts.length === 2 && method === 'GET') return json(res, 200, {request: publicRecord(record)});
    if (parts[2] === 'responses' && method === 'POST') {
      const body = await readJson(req);
      const entry = await responses.fromText(record, body.text);
      return json(res, 201, {response: entry});
    }
    if (parts[2] === 'card' && record.giftCard) {
      if (method === 'GET') {
        return json(res, 200, {balance: await giftcards.cardBalance(record.giftCard.address, record.chain.systemId)});
      }
      if (method === 'POST') {
        const body = await readJson(req);
        const amountSats = parseAmount(body.amount);
        const currencyName = !body.currency || body.currency === 'chain' ? record.chain.name : String(body.currency);
        const currency = await chain.resolveCurrency(currencyName);
        const funding = await giftcards.fundCard(record.giftCard, {amountSats, currency});
        record.giftCard.fundings = [funding, ...(record.giftCard.fundings || [])];
        store.putRecord(record);
        return json(res, 200, {funding});
      }
    }
    if (parts[2] === 'payment' && record.invoice && method === 'GET') {
      return json(res, 200, {payment: await invoices.checkPayment(record)});
    }
  }
  throw httpError(404, 'Not found.');
};

const callback = async (req, res, url, recordId) => {
  const record = store.getRecord(recordId);
  if (!record) return page(res, 404, 'Unknown request', 'This tester has no request with this ID.');
  const v2 = url.searchParams.get(responses.V2_PARAM);
  const v1 = url.searchParams.get(responses.V1_PARAM);
  if (!v2 && !v1) return page(res, 400, 'No response', 'This link does not carry a wallet response.');
  const format = v2 ? 'v2' : 'v1';
  const raw = v2 || v1;
  try {
    const bytes = Buffer.from(raw, 'base64url');
    if (v2) await responses.fromBytes(record, bytes, 'redirect');
    else await responses.fromLoginBytes(record, bytes, 'redirect');
  } catch (error) {
    responses.failure(record, {format, via: 'redirect', message: errorMessage(error), raw});
  }
  const local = `http://127.0.0.1:${PORT}/#/r/${record.id}`;
  if (isLoopbackHost(req.headers.host)) {
    return send(res, 302, '', 'text/plain', {location: `/#/r/${record.id}`});
  }
  return page(res, 200, 'Response received', 'The tester received the wallet’s response. Open the tester on this computer to see it.', local);
};

const webhook = async (req, res, recordId) => {
  const record = store.getRecord(recordId);
  if (!record) return json(res, 404, {error: 'Unknown request.'});
  const body = await readBody(req);
  const isJson = String(req.headers['content-type'] || '').includes('json');
  try {
    if (isJson) await responses.fromLoginJson(record, JSON.parse(body.toString('utf8')), 'webhook');
    else await responses.fromBytes(record, body, 'webhook');
  } catch (error) {
    responses.failure(record, {
      format: isJson ? 'v1' : 'v2',
      via: 'webhook',
      message: errorMessage(error),
      raw: body.toString('base64url').slice(0, 20000),
    });
  }
  return json(res, 200, {received: true});
};

const route = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  try {
    if (parts[0] === 'api') return await api(req, res, url);
    if (parts[0] === 'callback' && parts.length === 2 && req.method === 'GET') {
      return await callback(req, res, url, parts[1]);
    }
    if (parts[0] === 'webhook' && parts.length === 2 && req.method === 'POST') {
      return await webhook(req, res, parts[1]);
    }
    if (parts[0] === 'provision' && req.method === 'POST' && parts.length === 2) {
      const host = req.headers.host;
      const base = store.settings().publicUrl || `${isLoopbackHost(host) ? 'http' : 'https'}://${host}`;
      const response = await provisioning.handleRequest(parts[1], await readBody(req, 64 * 1024), base);
      return send(res, 200, JSON.stringify(response));
    }
    if (parts[0] === 'provision' && parts[1] === 'status' && parts.length === 3 && req.method === 'GET') {
      return send(res, 200, JSON.stringify(await provisioning.handleStatus(parts[2])));
    }
    const file = STATIC_FILES[url.pathname];
    if (file && req.method === 'GET') {
      // The stylesheet and icon also style the notice page a wallet sees through the public URL.
      const shared = url.pathname === '/styles.css' || url.pathname === '/icon.svg';
      if (!shared && !isLoopbackHost(req.headers.host)) {
        return page(res, 403, 'Not available', 'Open the tester at http://127.0.0.1 on the computer it runs on.');
      }
      return send(res, 200, fs.readFileSync(path.join(PUBLIC_DIR, file[0])), file[1], {
        'content-security-policy': CSP,
      });
    }
    return json(res, 404, {error: 'Not found.'});
  } catch (error) {
    const statusCode = error.status || (error instanceof daemon.DaemonError ? 502 : 400);
    if (!error.status && !(error instanceof daemon.DaemonError)) console.error(error);
    return json(res, statusCode, {error: errorMessage(error)});
  }
};

const start = () => {
  if (!RPC_USER || !RPC_PASSWORD) {
    console.error('Set VERUS_RPC_USER and VERUS_RPC_PASSWORD in .env (copy .env.example).');
    process.exit(1);
  }
  store.load();
  provisioning.resume();
  const server = http.createServer((req, res) => {
    route(req, res);
  });
  server.listen(PORT, HOST, () => {
    console.log(`Verus Request Tester: http://127.0.0.1:${PORT}`);
    console.log(`Daemon: ${RPC_URL}`);
    if (!isLoopbackHost(HOST)) console.warn(`Listening on ${HOST}; the UI still answers on loopback only.`);
  });
  const stop = () => {
    store.flush();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return server;
};

if (require.main === module) start();

module.exports = {start, route};
