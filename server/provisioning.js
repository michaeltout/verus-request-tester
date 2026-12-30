// A provisioning service for the requests this tester issues. The wallet posts a signed
// provisioning request to /provision/<record id>; the service answers with a signed decision and,
// in "register" mode, registers the identity on chain in the background.
const P = require('verus-typescript-primitives');

const daemon = require('./daemon');
const store = require('./store');
const {errorMessage, nowSeconds, randomIAddress} = require('./util');

const STATES = {
  pending: P.LOGIN_CONSENT_PROVISIONING_RESULT_STATE_PENDINGAPPROVAL.vdxfid,
  complete: P.LOGIN_CONSENT_PROVISIONING_RESULT_STATE_COMPLETE.vdxfid,
  failed: P.LOGIN_CONSENT_PROVISIONING_RESULT_STATE_FAILED.vdxfid,
};
const ERRORS = {
  unknown: P.LOGIN_CONSENT_PROVISIONING_ERROR_KEY_UNKNOWN.vdxfid,
  nameTaken: P.LOGIN_CONSENT_PROVISIONING_ERROR_KEY_NAMETAKEN.vdxfid,
  commit: P.LOGIN_CONSENT_PROVISIONING_ERROR_KEY_COMMIT_FAILED.vdxfid,
  creation: P.LOGIN_CONSENT_PROVISIONING_ERROR_KEY_CREATION_FAILED.vdxfid,
};
const STATE_LABELS = {
  [STATES.pending]: 'Pending',
  [STATES.complete]: 'Complete',
  [STATES.failed]: 'Failed',
};
const REGISTRATION_TIMEOUT_MS = 45 * 60 * 1000;
const RETRY_DELAY_MS = 30000;
const MAX_ATTEMPTS = 20;
// Errors that clear once the wallet's unconfirmed spends are mined, such as coins already spent by
// a transaction still in the mempool.
const TRANSIENT = /inputs-spent|missing-inputs|insufficient|conflict|mempool|too-long/i;
const running = new Set();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Posts for one request are decided one at a time, so concurrent copies of a shared request can't
// all pass the one-registration check before the first decision is stored.
const queues = new Map();
const oneAtATime = (key, task) => {
  const run = (queues.get(key) || Promise.resolve()).then(task);
  const settled = run.catch(() => {});
  queues.set(key, settled);
  settled.then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  return run;
};

const event = (record, text) => {
  record.provisioning.events = [{at: Date.now(), text}, ...(record.provisioning.events || [])].slice(0, 50);
};

const findDecision = decisionId => {
  const record = store.findRecord(
    r => r.provisioning && (r.provisioning.decisions || []).some(d => d.decisionId === decisionId)
  );
  return record
    ? {record, decision: record.provisioning.decisions.find(d => d.decisionId === decisionId)}
    : null;
};

// Signs the decision hash with the request's signer: Desktop checks it with verifyhash over
// decision.toSha256(), and the consent window requires this signer on status replies.
const signedResponse = async (record, stored) => {
  const result = new P.LoginConsentProvisioningResult({
    ...stored.result,
    provisioning_txids: (stored.result.provisioning_txids || []).map(
      item => new P.ProvisioningTxid(item.txid, item.vdxfkey)
    ),
  });
  const decision = new P.LoginConsentProvisioningDecision({
    decision_id: stored.decisionId,
    created_at: stored.createdAt,
    request: new P.LoginConsentProvisioningRequest(stored.request),
    result,
  });
  const signer = record.envelope.signer;
  const signature = await daemon.signHash(signer, decision.toSha256().toString('hex'));
  return new P.LoginConsentProvisioningResponse({
    system_id: record.chain.systemId,
    signing_id: signer,
    decision,
    signature: new P.VerusIDSignature({signature: signature.signature}, P.LOGIN_CONSENT_RESPONSE_SIG_VDXF_KEY),
  });
};

const failed = (key, description) => ({state: STATES.failed, error_key: ERRORS[key], error_desc: description});

const waitForConfirmation = async txid => {
  const deadline = Date.now() + REGISTRATION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const tx = await daemon.call('gettransaction', [txid]);
      if (tx.confirmations > 0) return;
    } catch {
      // Not in the wallet yet.
    }
    await new Promise(resolve => setTimeout(resolve, 15000));
  }
  throw new Error('The name commitment was not confirmed within 45 minutes.');
};

const commit = job =>
  daemon.call('registernamecommitment', [job.name, job.controlAddress, '', job.parent]);

// Retries a wallet call while it fails for a transient reason. Returns the result or throws.
const withRetries = async (record, label, call) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      const message = errorMessage(error);
      if (!TRANSIENT.test(message) || attempt >= MAX_ATTEMPTS) throw error;
      event(record, `${label} failed (${message}). Trying again in ${RETRY_DELAY_MS / 1000} seconds.`);
      store.putRecord(record);
      await sleep(RETRY_DELAY_MS);
    }
  }
};

const register = async (recordId, decisionId) => {
  if (running.has(decisionId)) return;
  running.add(decisionId);
  try {
    const record = store.getRecord(recordId);
    const stored = record.provisioning.decisions.find(d => d.decisionId === decisionId);
    const job = stored.job;

    if (!job.commitment) {
      job.commitment = await withRetries(record, 'The name commitment', () => commit(job));
      stored.result.provisioning_txids = [
        {txid: job.commitment.txid, vdxfkey: P.IDENTITY_NAME_COMMITMENT_TXID.vdxfid},
      ];
      event(record, `Sent the name commitment ${job.commitment.txid.slice(0, 12)}….`);
      store.putRecord(record);
    }

    event(record, `Waiting for the name commitment ${job.commitment.txid.slice(0, 12)}… to confirm.`);
    store.putRecord(record);
    await waitForConfirmation(job.commitment.txid);

    let result;
    try {
      const txid = await withRetries(record, 'The registration', () =>
        daemon.call('registeridentity', [
          {
            txid: job.commitment.txid,
            namereservation: job.commitment.namereservation,
            identity: {
              name: job.name,
              parent: job.parent,
              primaryaddresses: [job.primaryAddress],
              minimumsignatures: 1,
            },
          },
        ])
      );
      result = {
        ...stored.result,
        state: STATES.complete,
        provisioning_txids: [
          ...(stored.result.provisioning_txids || []),
          {txid, vdxfkey: P.IDENTITY_REGISTRATION_TXID.vdxfid},
        ],
      };
      event(record, `Registered ${stored.result.fully_qualified_name} in ${txid.slice(0, 12)}….`);
    } catch (error) {
      const message = errorMessage(error);
      result = {
        ...stored.result,
        ...failed(/already|exists/i.test(message) ? 'nameTaken' : 'creation', message),
      };
      event(record, `Registration failed: ${message}`);
    }
    stored.result = result;
    stored.job = {...job, done: true};
    store.putRecord(record);
  } catch (error) {
    const record = store.getRecord(recordId);
    if (record) {
      const stored = record.provisioning.decisions.find(d => d.decisionId === decisionId);
      const commitFailed = !stored.job?.commitment;
      stored.result = {...stored.result, ...failed(commitFailed ? 'commit' : 'creation', errorMessage(error))};
      stored.job = {...stored.job, done: true};
      event(record, `Registration stopped: ${errorMessage(error)}`);
      store.putRecord(record);
    }
  } finally {
    running.delete(decisionId);
  }
};

// The address that controls the name commitment: one of the signer's keys in this wallet.
const controlAddress = async signer => {
  const identity = await daemon.call('getidentity', [signer]);
  for (const address of identity.identity.primaryaddresses) {
    const info = await daemon.call('validateaddress', [address]);
    if (info.ismine) return address;
  }
  throw new Error('None of the signer’s primary addresses is in this wallet.');
};

const decide = async (record, request) => {
  const prov = record.provisioning;
  const challenge = request.challenge;
  const base = {system_id: record.chain.systemId};

  if (!challenge || challenge.challenge_id !== prov.challengeId) {
    return failed('unknown', 'This provisioning request is not for a request this tester issued.');
  }
  const signed =
    request.signing_address &&
    request.signature &&
    (await daemon.verifyHash(request.signing_address, request.signature.signature, challenge.toSha256().toString('hex')));
  if (!signed) return failed('unknown', 'The provisioning request’s signature does not verify.');

  const name = String(challenge.name || '').replace(/@$/, '').split('.')[0].trim();
  if (!name) return failed('unknown', 'The request names no identity to register.');
  // Only the parent and chain this tester offered: this wallet pays for the registration.
  const parent = prov.parent.id;
  if (challenge.parent && challenge.parent !== parent) {
    return failed('unknown', `This tester only registers names under ${prov.parent.display}.`);
  }
  if (challenge.system_id && challenge.system_id !== record.chain.systemId) {
    return failed('unknown', 'The request is for another chain.');
  }
  const parentIdentity = await daemon.call('getidentity', [parent]);
  const fullyQualifiedName = `${name}.${parentIdentity.fullyqualifiedname}`;
  const identityAddress = (await daemon.call('getvdxfid', [fullyQualifiedName])).vdxfid;
  const named = {
    ...base,
    identity_address: identityAddress,
    fully_qualified_name: fullyQualifiedName,
    parent,
  };

  try {
    await daemon.call('getidentity', [identityAddress]);
    return {...named, ...failed('nameTaken', `${fullyQualifiedName} already exists.`)};
  } catch {
    // The name is free.
  }

  if (prov.mode === 'fail') {
    return {...named, ...failed('unknown', 'This tester was set to refuse provisioning requests.')};
  }
  if (prov.mode === 'pending') return {...named, state: STATES.pending};
  // One registration per request, so a shared link can't be replayed to spend this wallet's funds.
  if ((prov.decisions || []).some(decision => decision.job)) {
    return {...named, ...failed('unknown', 'This request was already used for a registration. Create a new request.')};
  }

  const job = {
    name,
    parent,
    primaryAddress: request.signing_address,
    controlAddress: await controlAddress(record.envelope.signer),
    commitment: null,
  };
  try {
    job.commitment = await commit(job);
  } catch (error) {
    const message = errorMessage(error);
    // The wallet's coins are tied up in unconfirmed transactions: commit in the background.
    if (TRANSIENT.test(message)) return {...named, state: STATES.pending, job};
    return {...named, ...failed('commit', message)};
  }
  return {
    ...named,
    state: STATES.pending,
    provisioning_txids: [{txid: job.commitment.txid, vdxfkey: P.IDENTITY_NAME_COMMITMENT_TXID.vdxfid}],
    job,
  };
};

// POST /provision/<record id>. Returns the JSON body to send back.
const handleRequest = async (recordId, body, statusBase) => {
  const record = store.getRecord(recordId);
  if (!record || !record.provisioning) {
    throw Object.assign(new Error('No provisioning request with this ID.'), {status: 404});
  }
  let request;
  try {
    request = new P.LoginConsentProvisioningRequest(JSON.parse(body.toString('utf8')));
  } catch (error) {
    throw Object.assign(new Error(`Not a provisioning request: ${errorMessage(error)}`), {status: 400});
  }

  const stored = await oneAtATime(recordId, async () => {
    const decisionId = randomIAddress();
    const {job, ...result} = await decide(record, request);
    result.info_uri = `${statusBase}/provision/status/${decisionId}`;
    const decision = {
      decisionId,
      createdAt: nowSeconds(),
      request: request.toJson(),
      name: request.challenge?.name || null,
      primaryAddress: request.signing_address || null,
      result,
      job: job || null,
    };
    record.provisioning.decisions = [...(record.provisioning.decisions || []), decision];
    event(
      record,
      `Received a request for “${decision.name || '?'}” from ${decision.primaryAddress || 'an unknown address'}: ${STATE_LABELS[result.state] || result.state}${result.error_desc ? ` (${result.error_desc})` : ''}.`
    );
    store.putRecord(record);
    if (job) register(record.id, decisionId);
    return decision;
  });
  return signedResponse(record, stored);
};

// GET /provision/status/<decision id>, the info_uri the wallet polls.
const handleStatus = async decisionId => {
  const found = findDecision(decisionId);
  if (!found) throw Object.assign(new Error('Unknown provisioning decision.'), {status: 404});
  return signedResponse(found.record, found.decision);
};

// Picks up registrations that were waiting when the tester stopped.
const resume = () => {
  for (const record of store.listRecords()) {
    for (const decision of record.provisioning?.decisions || []) {
      if (decision.job && !decision.job.done && decision.result.state === STATES.pending) {
        register(record.id, decision.decisionId);
      }
    }
  }
};

const summary = record =>
  (record.provisioning?.decisions || []).map(d => ({
    decisionId: d.decisionId,
    name: d.result.fully_qualified_name || d.name,
    state: STATE_LABELS[d.result.state] || d.result.state,
    error: d.result.error_desc || null,
    txids: (d.result.provisioning_txids || []).map(t => t.txid),
  }));

module.exports = {handleRequest, handleStatus, resume, summary, STATES};
