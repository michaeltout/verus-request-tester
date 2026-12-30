// Reads the responses wallets send back, and checks them against the request this tester issued.
const crypto = require('crypto');

const P = require('verus-typescript-primitives');

const chain = require('./chain');
const daemon = require('./daemon');
const {check} = require('./envelope');
const store = require('./store');
const {errorMessage, sha256} = require('./util');

const V2_PARAM = P.GENERIC_RESPONSE_DEEPLINK_VDXF_KEY.vdxfid;
const V1_PARAM = P.LOGIN_CONSENT_RESPONSE_VDXF_KEY.vdxfid;

const safeJson = value => {
  try {
    return JSON.parse(JSON.stringify(value, (key, item) => (typeof item === 'bigint' ? item.toString() : item)));
  } catch {
    return null;
  }
};

const identityName = async address => {
  try {
    const found = await chain.findIdentity(address);
    if (found) return found.display;
    const result = await daemon.call('getidentity', [address]);
    return result.fullyqualifiedname ? result.fullyqualifiedname.replace(/\.VRSC(TEST)?@$/i, '@') : address;
  } catch {
    return address;
  }
};

const iAddressOf = compact => {
  if (!compact) return null;
  try {
    return compact.toIAddress();
  } catch {
    return null;
  }
};

// decryptdata returns the plaintext as hex when it was a plain byte string (Desktop's signdata
// path). Verus Mobile wraps the bytes in a data descriptor first; both are handled.
const findObjectData = value => {
  if (value == null || typeof value !== 'object') return null;
  if (typeof value.objectdata === 'string' && /^[0-9a-f]*$/i.test(value.objectdata)) {
    return Buffer.from(value.objectdata, 'hex');
  }
  for (const item of Object.values(value)) {
    const found = findObjectData(item);
    if (found) return found;
  }
  return null;
};

const decryptDescriptor = async descriptor => {
  const reply = await chain.getReplyKeys();
  const result = await daemon.call('decryptdata', [
    {datadescriptor: descriptor.toJson(), evk: reply.extendedViewingKey},
  ]);
  if (typeof result === 'string' && /^[0-9a-f]*$/i.test(result)) return Buffer.from(result, 'hex');
  const found = findObjectData(result);
  if (found) return found;
  throw new Error('decryptdata returned data in an unexpected shape.');
};

// Bytes that are a VdxfUniValue holding one data descriptor: the descriptor's object data.
const unwrapDescriptor = bytes => {
  const value = new P.VdxfUniValue();
  value.fromBuffer(bytes);
  for (const entry of value.values) {
    for (const item of Object.values(entry)) {
      if (item instanceof P.DataDescriptor) return Buffer.from(item.objectdata);
    }
  }
  throw new Error('The decrypted data holds no data descriptor.');
};

const parseDetails = (flags, bytes) => {
  const holder = new P.GenericResponse();
  holder.flags = flags;
  const end = holder.setDetailsFromBuffer(bytes, 0);
  if (end !== bytes.length) throw new Error('The decrypted details have trailing bytes.');
  return holder.details;
};

const decryptDetails = async response => {
  const bytes = await decryptDescriptor(response.details[0].data);
  const flags = response.flags.sub(P.GenericResponse.FLAG_DETAILS_ARE_ENCRYPTED);
  try {
    return parseDetails(flags, bytes);
  } catch {
    return parseDetails(flags, unwrapDescriptor(bytes));
  }
};

// A wallet answers as soon as it broadcasts, often before the daemon has indexed the transaction,
// and a reply may come from a wallet on another node: look a few times, in the wallet and mempool.
const findTransaction = async txid => {
  for (let attempt = 0; attempt < 6; attempt++) {
    for (const [method, params] of [['gettransaction', [txid]], ['getrawtransaction', [txid, 1]]]) {
      try {
        return await daemon.call(method, params);
      } catch {
        // Try the next way, then wait.
      }
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return null;
};

// Whether the identity's latest definition, mempool included (height -1), is the update the reply names.
const identityPointsAt = async (address, name, txid) => {
  try {
    const identity = await daemon.call('getidentity', [address, -1]);
    return identity.txid === txid
      ? check('pass', `${name} is defined by this transaction`)
      : check('warn', `${name} is not defined by this transaction`, `Its latest definition, mempool included, is ${identity.txid}.`);
  } catch {
    return check('info', `Could not look up ${name}`);
  }
};

const expectByRequestId = (record, requestId) =>
  (record?.expect || []).find(item => item.requestId && item.requestId === requestId) || null;

const credentialRows = objectdata => {
  const value = new P.VdxfUniValue();
  value.fromBuffer(Buffer.from(objectdata));
  const rows = [];
  for (const entry of value.values) {
    for (const [key, item] of Object.entries(entry)) {
      if (item instanceof P.Credential) {
        const json = item.toJson();
        rows.push({
          title: json.label || 'Credential',
          fields: [
            ['Credential key', json.credentialkey],
            ['Value', JSON.stringify(json.credential)],
            ['Scopes', JSON.stringify(json.scopes)],
          ],
        });
      } else {
        rows.push({title: 'Value', fields: [['Key', key], ['Data', JSON.stringify(safeJson(item))]]});
      }
    }
  }
  return rows;
};

const describeData = async (record, data, index) => {
  const requestId = iAddressOf(data.requestID);
  const expected = expectByRequestId(record, requestId);
  const descriptor = data.data;
  const out = {index, kind: expected ? expected.kind : 'data', title: 'Data', checks: [], fields: [], items: []};
  if (requestId) out.fields.push(['Request ID', requestId]);

  if (!expected) {
    out.checks.push(check('warn', 'No detail in the request has this request ID'));
    out.fields.push(['Data', JSON.stringify(safeJson(descriptor.toJson()))]);
    return out;
  }

  if (expected.kind === 'user-data') {
    out.title = 'Saved credentials';
    out.checks.push(check('pass', 'Answers the credentials detail'));
    try {
      out.items = credentialRows(descriptor.objectdata);
      out.checks.push(
        check(out.items.length > 0 ? 'pass' : 'info', `${out.items.length} credential(s) returned`)
      );
    } catch (error) {
      out.checks.push(check('fail', 'The credentials could not be read', errorMessage(error)));
    }
    return out;
  }

  if (expected.kind === 'app-encryption') {
    out.title = 'App encryption keys';
    out.checks.push(check('pass', 'Answers the app encryption detail'));
    if (!descriptor.hasEncryptedData()) {
      out.checks.push(check('fail', 'The keys arrived unencrypted'));
      return out;
    }
    try {
      const bytes = await decryptDescriptor(descriptor);
      const keys = new P.AppEncryptionResponseDetails();
      let plain = bytes;
      try {
        keys.fromBuffer(plain);
      } catch {
        plain = unwrapDescriptor(bytes);
        keys.fromBuffer(plain);
      }
      const json = keys.toJson();
      out.checks.push(check('pass', 'Keys decrypted with this tester’s reply key'));
      const hasEsk = keys.containsExtendedSpendingKey();
      out.checks.push(
        check(
          hasEsk === expected.returnSpendingKey ? 'pass' : 'fail',
          hasEsk ? 'Spending key included' : 'No spending key',
          expected.returnSpendingKey ? 'The request asked for the spending key.' : 'The request did not ask for it.'
        )
      );
      const keysRequestId = iAddressOf(keys.requestID);
      if (keysRequestId) {
        out.checks.push(
          check(keysRequestId === requestId ? 'pass' : 'fail', 'Key response names the detail’s request ID')
        );
      }
      out.fields.push(
        ['Address', json.address],
        ['Incoming viewing key', json.incomingviewingkey],
        ['Extended viewing key', json.extendedviewingkey]
      );
      if (json.extendedspendingkey) out.fields.push(['Extended spending key', json.extendedspendingkey]);
    } catch (error) {
      out.checks.push(check('fail', 'The keys could not be decrypted', errorMessage(error)));
    }
    return out;
  }

  if (expected.kind === 'data-packet') {
    out.title = 'Data packet signatures';
    out.checks.push(check('pass', 'Answers the data packet detail'));
    let signatures = [];
    try {
      const value = new P.VdxfUniValue();
      value.fromBuffer(Buffer.from(descriptor.objectdata));
      signatures = value.values.flatMap(entry =>
        Object.values(entry).filter(item => item instanceof P.SignatureData)
      );
    } catch (error) {
      out.checks.push(check('fail', 'The signatures could not be read', errorMessage(error)));
      return out;
    }
    out.checks.push(
      check(
        signatures.length === expected.items.length ? 'pass' : 'fail',
        `${signatures.length} of ${expected.items.length} item signatures present`
      )
    );
    for (const [i, item] of expected.items.entries()) {
      const signature = signatures[i];
      if (!signature) continue;
      const expectedHash = sha256(Buffer.from(item.hex, 'hex')).toString('hex');
      const hashMatches = signature.signatureHash.toString('hex') === expectedHash;
      const verified =
        hashMatches &&
        (await daemon.verifyHash(
          signature.identityID,
          signature.signatureAsVch.toString('base64'),
          expectedHash
        ));
      out.checks.push(
        check(
          verified ? 'pass' : 'fail',
          `${item.label}: ${verified ? 'signature verifies' : hashMatches ? 'signature does not verify' : 'signed different bytes'}`,
          `Signed by ${await identityName(signature.identityID)}`
        )
      );
    }
    return out;
  }

  out.fields.push(['Data', JSON.stringify(safeJson(descriptor.toJson()))]);
  return out;
};

const describeDetail = async (record, ordinal, index) => {
  if (ordinal instanceof P.AuthenticationResponseOrdinalVDXFObject) {
    const requestId = iAddressOf(ordinal.data.requestID);
    const auth = (record?.expect || []).find(item => item.kind === 'authentication');
    const out = {index, kind: 'authentication', title: 'Authentication', checks: [], fields: [], items: []};
    if (!requestId) {
      out.checks.push(check('warn', 'The authentication response has no request ID'));
    } else if (auth && requestId === auth.requestId) {
      out.checks.push(check('pass', 'Names the authentication detail’s request ID', requestId));
    } else if (record?.request?.requestId === requestId) {
      out.checks.push(
        check('info', 'Names the request’s envelope ID', 'Verus Mobile uses the envelope ID; Verus Desktop uses the detail’s.')
      );
    } else {
      out.checks.push(check('fail', 'Names a request ID this request does not have', requestId));
    }
    if (auth?.expiryTime && Date.now() / 1000 > auth.expiryTime) {
      out.checks.push(check('warn', 'Arrived after the sign-in expired'));
    }
    return out;
  }
  if (ordinal instanceof P.DataResponseOrdinalVDXFObject) return describeData(record, ordinal.data, index);
  if (ordinal instanceof P.IdentityUpdateResponseOrdinalVDXFObject) {
    const out = {index, kind: 'identity-update', title: 'Identity update', checks: [], fields: [], items: []};
    const data = ordinal.data;
    const requestId = iAddressOf(data.requestID);
    const expected = expectByRequestId(record, requestId) || (record?.expect || []).find(i => i.kind === 'identity-update');
    if (requestId) out.fields.push(['Request ID', requestId]);
    if (expected && requestId === expected.requestId) out.checks.push(check('pass', 'Answers the identity update detail'));
    else out.checks.push(check('warn', 'The request ID does not match the identity update detail'));
    if (data.containsTxid()) {
      const txid = data.getTxidString();
      out.fields.push(['Transaction', txid]);
      const tx = await findTransaction(txid);
      if (tx) {
        out.checks.push(check('pass', `Transaction found: ${tx.confirmations || 0} confirmation(s)`));
        if (expected?.target) out.checks.push(await identityPointsAt(expected.target, expected.targetName, txid));
      } else {
        out.checks.push(check('warn', 'Transaction not found on this daemon', txid));
      }
    } else {
      out.checks.push(check('fail', 'No transaction ID'));
    }
    return out;
  }
  if (ordinal instanceof P.AppEncryptionResponseOrdinalVDXFObject) {
    return {
      index,
      kind: 'app-encryption',
      title: 'App encryption keys',
      checks: [check('fail', 'App keys arrived in plain text', 'Both wallets must seal them to the request’s address.')],
      fields: [],
      items: [],
    };
  }
  return {
    index,
    kind: 'unknown',
    title: `Detail type ${ordinal.type ? ordinal.type.toString() : '?'}`,
    checks: [check('info', 'This tester does not read this detail type')],
    fields: [['Data', JSON.stringify(safeJson(ordinal.toJson ? ordinal.toJson() : {}))]],
    items: [],
  };
};

const processGenericResponse = async (record, bytes, via) => {
  const entry = {
    id: crypto.randomBytes(6).toString('hex'),
    receivedAt: Date.now(),
    via,
    format: 'v2',
    checks: [],
    details: [],
    signer: null,
    raw: bytes.toString('base64url'),
  };
  let response;
  try {
    response = new P.GenericResponse();
    const end = response.fromBuffer(bytes);
    if (end !== bytes.length) throw new Error('The response has trailing bytes.');
    entry.json = safeJson(response.toJson());
  } catch (error) {
    entry.checks.push(check('fail', 'The response could not be read', errorMessage(error)));
    return finish(entry);
  }

  if (record?.request?.hash) {
    const matches = response.requestHash && response.requestHash.toString('hex') === record.request.hash;
    entry.checks.push(
      check(matches ? 'pass' : 'fail', matches ? 'Answers this request' : 'Answers a different request', 'Compares the response’s request hash with this request.')
    );
    const requestId = iAddressOf(response.requestID);
    if (record.request.requestId) {
      entry.checks.push(
        check(
          requestId === record.request.requestId ? 'pass' : 'warn',
          requestId === record.request.requestId ? 'Repeats the request ID' : 'Does not repeat the request ID'
        )
      );
    }
  }

  if (!response.isSigned() || !response.signature) {
    entry.checks.push(check('fail', 'The response is not signed'));
  } else {
    const signer = response.signature.identityID.toIAddress();
    entry.signer = {address: signer, name: await identityName(signer)};
    const verified = await daemon.verifyHash(
      signer,
      response.signature.signatureAsVch.toString('base64'),
      response.getRawDataSha256().toString('hex')
    );
    entry.checks.push(
      check(verified ? 'pass' : 'fail', verified ? `Signed by ${entry.signer.name}` : 'The signature does not verify', 'verifyhash over the response hash.')
    );
    const version = response.signature.version.toNumber();
    entry.checks.push(
      version === 1
        ? check('pass', 'Signature data version 1')
        : check('warn', `Signature data version ${version}`, 'The library names version 0 VERSION_INVALID. Verus Mobile writes version 1 and refuses other versions in its own responses.')
    );
  }

  entry.checks.push(
    response.hasHandledBy()
      ? check('pass', `Names the wallet that handled it (${response.handledBy})`)
      : check('info', 'Does not name the wallet that handled it', 'Verus Mobile sets handledBy on its responses.')
  );
  if (record?.chain && response.isTestnet() !== record.chain.testnet) {
    entry.checks.push(check('fail', 'The response is for a different network'));
  }
  if (record?.envelope?.appScope) {
    const echoed = iAddressOf(response.appOrDelegatorID);
    entry.checks.push(
      echoed === record.envelope.appScope
        ? check('pass', 'Repeats the app scope')
        : check('info', 'Does not repeat the app scope', 'Verus Mobile copies appOrDelegatorID into its responses.')
    );
  }

  let details = response.details || [];
  if (response.detailsAreEncrypted()) {
    try {
      details = await decryptDetails(response);
      entry.checks.push(check('pass', 'Details decrypted with this tester’s reply key'));
    } catch (error) {
      details = [];
      entry.checks.push(check('fail', 'The details could not be decrypted', errorMessage(error)));
    }
    if (record && !record.envelope?.encryptReply) {
      entry.checks.push(check('info', 'Details are encrypted although the request did not ask for it'));
    }
  } else if (record?.envelope?.encryptReply) {
    entry.checks.push(check('fail', 'Details are not encrypted', 'The request named an encryptResponseToAddress.'));
  }

  for (const [index, ordinal] of details.entries()) {
    try {
      entry.details.push(await describeDetail(record, ordinal, index));
    } catch (error) {
      entry.details.push({
        index,
        kind: 'error',
        title: 'Unreadable detail',
        checks: [check('fail', 'The detail could not be read', errorMessage(error))],
        fields: [],
        items: [],
      });
    }
  }
  return finish(entry);
};

const processLoginResponse = async (record, response, via) => {
  const entry = {
    id: crypto.randomBytes(6).toString('hex'),
    receivedAt: Date.now(),
    via,
    format: 'v1',
    checks: [],
    details: [],
    signer: null,
    json: safeJson(response.toJson()),
  };
  try {
    entry.raw = response.toBuffer().toString('base64url');
  } catch {
    entry.raw = null;
  }
  const decisionRequest = response.decision && response.decision.request;
  if (record?.request?.challengeId) {
    const challengeId = decisionRequest?.challenge?.challenge_id;
    entry.checks.push(
      check(challengeId === record.request.challengeId ? 'pass' : 'fail', challengeId === record.request.challengeId ? 'Answers this request' : 'Answers a different request', 'Compares the challenge ID inside the decision.')
    );
    try {
      const same = new P.LoginConsentRequest(decisionRequest).toBuffer().toString('hex') === record.request.hex;
      entry.checks.push(check(same ? 'pass' : 'warn', same ? 'Embeds the original request unchanged' : 'The embedded request differs from the original'));
    } catch (error) {
      entry.checks.push(check('warn', 'The embedded request could not be compared', errorMessage(error)));
    }
  }
  const signer = response.signing_id;
  entry.signer = {address: signer, name: await identityName(signer)};
  const verified =
    response.signature &&
    (await daemon.verifyHash(signer, response.signature.signature, response.decision.toSha256().toString('hex')));
  entry.checks.push(
    check(verified ? 'pass' : 'fail', verified ? `Signed by ${entry.signer.name}` : 'The signature does not verify', 'verifyhash over the decision hash.')
  );
  entry.details.push({
    index: 0,
    kind: 'login-v1',
    title: 'Login decision',
    checks: [],
    fields: [
      ['Signed in as', `${entry.signer.name} (${signer})`],
      ['Decision ID', response.decision.decision_id],
    ],
    items: [],
  });
  return finish(entry);
};

const finish = entry => {
  const statuses = [...entry.checks, ...entry.details.flatMap(d => d.checks)].map(c => c.status);
  entry.verdict = statuses.includes('fail') ? 'fail' : statuses.includes('warn') ? 'warn' : 'pass';
  return entry;
};

const attach = (record, entry) => {
  if (!record) return entry;
  record.responses = [entry, ...(record.responses || [])].slice(0, 20);
  record.status = entry.verdict === 'fail' ? 'failed' : 'answered';
  store.putRecord(record);
  return entry;
};

// A pasted response: a callback URL, base64url or hex bytes, or v1 JSON.
const fromText = async (record, text) => {
  const value = String(text || '').trim();
  if (!value) throw new Error('Paste a response first.');
  if (/^https?:\/\//i.test(value) || value.includes('?')) {
    const url = new URL(value, 'http://localhost');
    if (url.searchParams.has(V2_PARAM)) return fromBytes(record, Buffer.from(url.searchParams.get(V2_PARAM), 'base64url'), 'pasted');
    if (url.searchParams.has(V1_PARAM)) return fromLoginBytes(record, Buffer.from(url.searchParams.get(V1_PARAM), 'base64url'), 'pasted');
    throw new Error('The link holds no response.');
  }
  if (value.startsWith('{')) return fromLoginJson(record, JSON.parse(value), 'pasted');
  const bytes = /^[0-9a-f]+$/i.test(value) && value.length % 2 === 0 ? Buffer.from(value, 'hex') : Buffer.from(value, 'base64url');
  if (record?.format === 'v1') return fromLoginBytes(record, bytes, 'pasted');
  return fromBytes(record, bytes, 'pasted');
};

const fromBytes = async (record, bytes, via) => attach(record, await processGenericResponse(record, bytes, via));

const fromLoginBytes = async (record, bytes, via) => {
  const response = new P.LoginConsentResponse();
  response.fromBuffer(bytes);
  return attach(record, await processLoginResponse(record, response, via));
};

const fromLoginJson = async (record, json, via) =>
  attach(record, await processLoginResponse(record, new P.LoginConsentResponse(json), via));

// A response that could not even be parsed still shows up, with the reason.
const failure = (record, {format, via, message, raw = null}) =>
  attach(
    record,
    finish({
      id: crypto.randomBytes(6).toString('hex'),
      receivedAt: Date.now(),
      via,
      format,
      checks: [check('fail', 'The response could not be read', message)],
      details: [],
      signer: null,
      raw,
    })
  );

module.exports = {V1_PARAM, V2_PARAM, failure, fromBytes, fromLoginBytes, fromLoginJson, fromText};
