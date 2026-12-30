// End-to-end check of the tester against the daemon in .env. It starts a second server on its
// own port and data folder, creates every request type, answers them the way Verus Desktop's
// consent window does, and checks what the tester makes of each reply. It signs and encrypts with
// the daemon but broadcasts nothing.
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.PORT = process.env.SELFTEST_PORT || '4798';
process.env.TESTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'verus-request-tester-'));

const bip39 = require('bip39');
const P = require('verus-typescript-primitives');

const daemon = require('../server/daemon');
const giftcards = require('../server/giftcards');
const {sha256} = require('../server/util');
const wallet = require('./simulateWallet');

const BASE = `http://127.0.0.1:${process.env.PORT}`;
// Computed with Verus Desktop's own seedToWif for the entropy sha256("tester-vector-0").
const DESKTOP_VECTOR = 'R9Jsb1JYnMgnKUoLUkkvZacoCnRWw9aAB3';

let failures = 0;
const ok = (name, condition, detail = '') => {
  if (!condition) failures++;
  console.log(`${condition ? '  ✓' : '  ✗'} ${name}${!condition && detail ? ` — ${detail}` : ''}`);
};

const call = async (method, url, body, headers = {}) => {
  const response = await fetch(`${BASE}${url}`, {
    method,
    redirect: 'manual',
    headers: {'content-type': 'application/json', ...headers},
    body: body == null ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return {status: response.status, json, text};
};

const create = async (type, options = {}) => {
  const {status, json} = await call('POST', '/api/requests', {type, options});
  if (status !== 201) throw new Error(`${type}: ${json && json.error}`);
  return json.request;
};

const latest = async id => (await call('GET', `/api/requests/${id}`)).json.request;

const failingChecks = checks => checks.filter(c => c.status === 'fail').map(c => c.title).join('; ');

const deliverRedirect = async (record, bytes, param) =>
  call('GET', `/callback/${record.id}?${param}=${bytes.toString('base64url')}`);

const section = title => console.log(`\n${title}`);

const main = async () => {
  require('../server/index').start();
  await new Promise(resolve => setTimeout(resolve, 300));

  section('Daemon and wallet');
  const status = (await call('GET', '/api/status')).json;
  ok('The tester reaches the daemon', status.ok, status.error);
  if (!status.ok) return;
  const chain = status.chain;
  const signer = (await call('GET', '/api/catalog')).json.types.find(t => t.id === 'authentication')
    .fields.find(f => f.key === 'signer').default;
  const user = status.identities.find(
    id => id.canSign && id.singleSig && id.privateAddress && id.address !== signer
  );
  ok('The wallet has a second identity to answer with', !!user);
  const userIdentity = (await daemon.call('getidentity', [user.address])).identity;
  const walletTxid = (await daemon.call('listtransactions', ['*', 1]))[0].txid;
  console.log(`    signer ${signer}, user ${user.display}`);

  section('Gift card keys');
  const vector = giftcards.keysFromMnemonic(
    bip39.entropyToMnemonic(sha256(Buffer.from('tester-vector-0')))
  );
  ok('Card address derivation matches Verus Desktop', vector.address === DESKTOP_VECTOR, vector.address);

  const results = {};
  // The transaction that defines the identity an update request targets, as a real reply names it.
  const definingTxid = async record =>
    (await daemon.call('getidentity', [record.expect.find(item => item.target).target, -1])).txid;
  const answer = async (label, type, options, {via = 'redirect', expect = 'pass', mutate, txidFor} = {}) => {
    section(label);
    const record = await create(type, options);
    ok('Request created and its checks pass', !failingChecks(record.checks), failingChecks(record.checks));
    const request = new P.GenericRequest();
    request.fromBuffer(Buffer.from(record.request.hex, 'hex'));
    let bytes = await wallet.answerGenericRequest({
      request,
      user: user.address,
      userPrivateAddress: userIdentity.privateaddress,
      chain,
      walletTxid: txidFor ? await txidFor(record) : walletTxid,
    });
    if (mutate) bytes = await mutate(bytes, request);
    const delivered =
      via === 'redirect'
        ? await deliverRedirect(record, bytes, P.GENERIC_RESPONSE_DEEPLINK_VDXF_KEY.vdxfid)
        : await call('POST', `/webhook/${record.id}`, bytes, {'content-type': 'application/octet-stream'});
    ok(`Delivered by ${via}`, via === 'redirect' ? delivered.status === 302 : delivered.status === 200, String(delivered.status));
    const after = await latest(record.id);
    const entry = after.responses[0];
    const problems = [...entry.checks, ...entry.details.flatMap(d => d.checks)]
      .filter(c => c.status === 'fail' || c.status === 'warn')
      .map(c => `${c.status}: ${c.title}`);
    ok(`Reply verdict is ${expect}`, entry.verdict === expect, `${entry.verdict} (${problems.join('; ')})`);
    results[label] = {record: after, entry};
    return {record: after, entry};
  };

  await answer('Authentication, redirect reply', 'authentication', {});
  await answer('Authentication, encrypted reply by POST', 'authentication', {encryptReply: true, responseMode: 'redirect'}, {via: 'webhook'});
  const creds = await answer('Saved credentials (encrypted reply)', 'user-data', {});
  ok('One credential was read back', creds.entry.details.some(d => d.kind === 'user-data' && d.items.length === 1));
  const keys = await answer('App encryption keys with spending key', 'app-encryption', {returnSpendingKey: true});
  ok(
    'Keys were decrypted and include a spending key',
    keys.entry.details.some(d => d.kind === 'app-encryption' && d.fields.some(f => f[0] === 'Extended spending key'))
  );
  await answer('App encryption keys, encrypted reply and app scope', 'app-encryption', {encryptReply: true, appScope: signer});
  const packet = await answer('Data packet', 'data-packet', {});
  ok(
    'Every item signature was verified',
    packet.entry.details.some(d => d.kind === 'data-packet' && d.checks.filter(c => c.title.includes('signature verifies')).length === 3)
  );
  const update = await answer('Identity update', 'identity-update', {}, {txidFor: definingTxid});
  const updateRequest = P.GenericRequest.fromWalletDeeplinkUri(update.record.request.link);
  const updateDetail = updateRequest.details.find(d => d instanceof P.IdentityUpdateRequestOrdinalVDXFObject).data;
  const noteKeys = updateDetail.getContentMultiMapKeys().filter(key => key.endsWith('::tester.note'));
  ok(
    'The note key is in the signer’s namespace, as wallets require',
    noteKeys.length === 1 && P.getDataKey(noteKeys[0]).namespace === updateRequest.signature.identityID.toIAddress(),
    noteKeys.join(', ')
  );

  section('Replies that must be flagged');
  // The answering identity's own defining transaction: found on chain, but it doesn't define the target.
  await answer('Identity update naming another transaction', 'identity-update', {}, {
    expect: 'warn',
    txidFor: async () => (await daemon.call('getidentity', [user.address, -1])).txid,
  });
  await answer('Signature data version 0 (as Desktop writes it)', 'authentication', {}, {
    expect: 'warn',
    mutate: async (bytes, request) => {
      const response = new P.GenericResponse();
      response.fromBuffer(bytes);
      response.signature.version = new (require('bn.js'))(0);
      const signed = await daemon.signHash(user.address, response.getRawDataSha256().toString('hex'));
      response.signature.signatureAsVch = Buffer.from(signed.signature, 'base64');
      return response.toBuffer();
    },
  });
  await answer('Tampered signature', 'authentication', {}, {
    expect: 'fail',
    mutate: async bytes => {
      const response = new P.GenericResponse();
      response.fromBuffer(bytes);
      response.signature.signatureAsVch[20] ^= 0xff;
      return response.toBuffer();
    },
  });
  const other = await create('authentication', {});
  await answer('Reply to a different request', 'authentication', {}, {
    expect: 'fail',
    mutate: async () => {
      const request = new P.GenericRequest();
      request.fromBuffer(Buffer.from(other.request.hex, 'hex'));
      return wallet.answerGenericRequest({request, user: user.address, userPrivateAddress: userIdentity.privateaddress, chain, walletTxid});
    },
  });
  await answer('Unencrypted credentials', 'user-data', {}, {
    expect: 'fail',
    mutate: async (bytes, request) => {
      const plain = new P.GenericRequest();
      plain.fromBuffer(request.toBuffer());
      plain.encryptResponseToAddress = undefined;
      plain.flags = plain.flags.sub(P.GenericRequest.FLAG_HAS_ENCRYPT_RESPONSE_TO_ADDRESS);
      const unencrypted = await wallet.answerGenericRequest({request: plain, user: user.address, userPrivateAddress: userIdentity.privateaddress, chain, walletTxid});
      // Keep the original request hash, so only the missing encryption is wrong.
      const response = new P.GenericResponse();
      response.fromBuffer(unencrypted);
      response.requestHash = request.getRawDataSha256();
      const signed = await daemon.signHash(user.address, response.getRawDataSha256().toString('hex'));
      response.signature.signatureAsVch = Buffer.from(signed.signature, 'base64');
      return response.toBuffer();
    },
  });

  section('Login (v1)');
  const login = await create('login-v1', {});
  ok('Request created and its checks pass', !failingChecks(login.checks), failingChecks(login.checks));
  const loginResponse = await wallet.answerLoginRequest({requestJson: login.request.json, user: user.address, chain});
  await deliverRedirect(login, loginResponse.toBuffer(), P.LOGIN_CONSENT_RESPONSE_VDXF_KEY.vdxfid);
  let loginAfter = await latest(login.id);
  ok('Redirect reply verdict is pass', loginAfter.responses[0]?.verdict === 'pass', JSON.stringify(loginAfter.responses[0]?.checks));

  await call('POST', '/api/settings', {publicUrl: 'https://tester.example'});
  const hook = await create('login-v1', {v1Reply: 'webhook'});
  const hookResponse = await wallet.answerLoginRequest({requestJson: hook.request.json, user: user.address, chain});
  await call('POST', `/webhook/${hook.id}`, JSON.stringify(hookResponse.toJson()));
  loginAfter = await latest(hook.id);
  ok('Webhook reply verdict is pass', loginAfter.responses[0]?.verdict === 'pass', JSON.stringify(loginAfter.responses[0]?.checks));

  section('Identity provisioning');
  for (const mode of ['pending', 'fail']) {
    const record = await create('provisioning', {serviceMode: mode});
    ok(`(${mode}) Request created and its checks pass`, !failingChecks(record.checks), failingChecks(record.checks));
    const name = wallet.randomName();
    const request = await wallet.provisioningRequest({
      challengeId: record.request.requestId,
      name,
      parent: record.provisioning.parent.id,
      systemId: chain.systemId,
      signingAddress: userIdentity.primaryaddresses[0],
    });
    const posted = await call('POST', `/provision/${record.id}`, JSON.stringify(request));
    ok(`(${mode}) Webhook answers`, posted.status === 200, posted.text.slice(0, 200));
    // What Desktop does with the reply: rebuild it, then verifyhash over the decision hash.
    const reply = new P.LoginConsentProvisioningResponse(posted.json);
    const verified = await daemon.verifyHash(reply.signing_id, reply.signature.signature, reply.decision.toSha256().toString('hex'));
    ok(`(${mode}) Reply signature verifies the way Desktop checks it`, verified);
    ok(`(${mode}) Reply is signed by the request's signer`, reply.signing_id === signer);
    const result = reply.decision.result;
    const parentFqn = (await daemon.call('getidentity', [record.provisioning.parent.id])).fullyqualifiedname;
    const fqn = `${name}.${parentFqn}`;
    const nameId = (await daemon.call('getvdxfid', [fqn])).vdxfid;
    ok(`(${mode}) Name and ID match what the consent window computes`, result.fully_qualified_name === fqn && result.identity_address === nameId, `${result.fully_qualified_name} ${result.identity_address}`);
    const expectedState = mode === 'fail' ? P.LOGIN_CONSENT_PROVISIONING_RESULT_STATE_FAILED.vdxfid : P.LOGIN_CONSENT_PROVISIONING_RESULT_STATE_PENDINGAPPROVAL.vdxfid;
    ok(`(${mode}) State is ${mode === 'fail' ? 'failed' : 'pending'}`, result.state === expectedState, result.state);
    const statusPath = new URL(result.info_uri).pathname;
    const polled = await call('GET', statusPath);
    const pollReply = new P.LoginConsentProvisioningResponse(polled.json);
    ok(`(${mode}) Status URI answers with a verifiable reply`, await daemon.verifyHash(pollReply.signing_id, pollReply.signature.signature, pollReply.decision.toSha256().toString('hex')));
  }
  const wrong = await create('provisioning', {serviceMode: 'pending'});
  const forged = await wallet.provisioningRequest({challengeId: 'iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq', name: wallet.randomName(), parent: wrong.provisioning.parent.id, systemId: chain.systemId, signingAddress: userIdentity.primaryaddresses[0]});
  const refused = new P.LoginConsentProvisioningResponse((await call('POST', `/provision/${wrong.id}`, JSON.stringify(forged))).json);
  ok('A request for another challenge is refused', refused.decision.result.state === P.LOGIN_CONSENT_PROVISIONING_RESULT_STATE_FAILED.vdxfid);
  // A root ID would cost this wallet 100 coins: only the offered parent is accepted.
  const rootRequest = await wallet.provisioningRequest({challengeId: wrong.request.requestId, name: wallet.randomName(), parent: chain.systemId, systemId: chain.systemId, signingAddress: userIdentity.primaryaddresses[0]});
  const rootRefused = new P.LoginConsentProvisioningResponse((await call('POST', `/provision/${wrong.id}`, JSON.stringify(rootRequest))).json);
  ok('A request for another parent is refused', rootRefused.decision.result.state === P.LOGIN_CONSENT_PROVISIONING_RESULT_STATE_FAILED.vdxfid && /only registers names under/.test(rootRefused.decision.result.error_desc || ''), rootRefused.decision.result.error_desc);

  section('Payments');
  const invoice = await create('invoice', {tagged: true, expiryBlocks: 10});
  ok('Invoice created and its checks pass', !failingChecks(invoice.checks), failingChecks(invoice.checks));
  const decoded = P.GenericRequest.fromWalletDeeplinkUri(invoice.request.link).details[0].data;
  ok('Invoice decodes with amount, tag and expiry', decoded.amount.toString() === '1000000' && decoded.isTagged() && decoded.expires());
  const payment = (await call('GET', `/api/requests/${invoice.id}/payment`)).json;
  ok('Payment check runs', payment.payment && typeof payment.payment.status === 'string', JSON.stringify(payment));
  const anyInvoice = await create('invoice', {signed: false, anyAmount: true, anyDestination: true});
  ok('Unsigned any-amount, any-destination invoice passes', !failingChecks(anyInvoice.checks), failingChecks(anyInvoice.checks));

  const card = await create('gift-card', {password: 'correct horse'});
  ok('Gift card created and its checks pass', !failingChecks(card.checks), failingChecks(card.checks));
  const cardDetail = P.GenericRequest.fromWalletDeeplinkUri(card.request.link).details[0].data;
  const entropy = await giftcards.saltedDecrypt('correct horse', Buffer.from(cardDetail.data), cardDetail.KDFIters.toNumber());
  ok('The card decrypts with its password to the shown address', giftcards.keysFromMnemonic(bip39.entropyToMnemonic(entropy)).address === card.giftCard.address);
  const balance = (await call('GET', `/api/requests/${card.id}/card`)).json;
  ok('Card balance lookup runs', balance.balance && balance.balance.outputs === 0, JSON.stringify(balance));
  const template = await daemon.call('sendcurrency', ['*', [{currency: chain.systemId, amount: 0.01, address: card.giftCard.address}], 1, 0.0001, true]);
  ok('A funding transaction can be built (not broadcast)', !!(template && (template.hextx || template.outputtotals || typeof template === 'object')));

  const backup = await create('wallet-backup', {});
  ok('Wallet backup request created', !failingChecks(backup.checks), failingChecks(backup.checks));

  section('Local-only API');
  const foreign = await call('POST', '/api/requests', {type: 'authentication'}, {origin: 'https://evil.example'});
  ok('A cross-origin API call is refused', foreign.status === 403, String(foreign.status));
  const plain = await call('POST', '/api/requests', '{"type":"authentication"}', {'content-type': 'text/plain'});
  ok('A non-JSON API call is refused', plain.status === 415, String(plain.status));
  // fetch always sends the URL's host, so this one goes through http.request.
  const tunneledStatus = await new Promise((resolve, reject) => {
    require('http')
      .get(`${BASE}/api/status`, {headers: {host: 'tester.example'}}, res => {
        res.resume();
        resolve(res.statusCode);
      })
      .on('error', reject);
  });
  ok('The API is refused on a non-loopback host', tunneledStatus === 403, String(tunneledStatus));

  console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
};

main()
  .catch(error => {
    failures++;
    console.error(error);
  })
  .finally(() => {
    fs.rmSync(process.env.TESTER_DATA_DIR, {recursive: true, force: true});
    process.exit(failures === 0 ? 0 : 1);
  });
