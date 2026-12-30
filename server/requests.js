// The request catalog shown in the UI, and request creation.
const P = require('verus-typescript-primitives');

const chain = require('./chain');
const {PORT} = require('./config');
const daemon = require('./daemon');
const envelope = require('./envelope');
const store = require('./store');
const {authenticationDetail} = require('./types/authentication');
const {newRecordId} = require('./util');

const TYPES = [
  require('./types/loginV1'),
  require('./types/authentication').type,
  require('./types/provisioning'),
  require('./types/userData'),
  require('./types/appEncryption'),
  require('./types/dataPacket'),
  require('./types/identityUpdate'),
  require('./types/invoice'),
  require('./types/giftCard'),
  require('./types/walletBackup'),
];
const TYPES_BY_ID = new Map(TYPES.map(type => [type.id, type]));

const makeContext = async () => {
  const [chainInfo, identities, reply] = await Promise.all([
    chain.getChain(),
    chain.getIdentities(),
    chain.getReplyKeys(),
  ]);
  const preferred = chain.preferredIdentity(identities);
  return {
    chain: chainInfo,
    identities,
    reply,
    publicUrl: store.settings().publicUrl || '',
    localBase: `http://127.0.0.1:${PORT}`,
    defaultIdentity: preferred ? preferred.address : null,
    resolveIdentity: chain.resolveIdentity,
    resolveCurrency: chain.resolveCurrency,
    // A namespace for new IDs: a currency ("dudecoin") or an identity, with its full name as the
    // consent window computes it (getidentity's fullyqualifiedname).
    async resolveNamespace(name) {
      const text = String(name || '').trim() || chainInfo.name;
      let id;
      try {
        id = (await daemon.call('getcurrency', [text])).currencyid;
      } catch {
        try {
          id = (await daemon.call('getidentity', [text.endsWith('@') ? text : `${text}@`])).identity
            .identityaddress;
        } catch {
          throw new Error(`No currency or identity named “${text}” was found on ${chainInfo.name}.`);
        }
      }
      const identity = await daemon.call('getidentity', [id]);
      return {id, fullyQualifiedName: identity.fullyqualifiedname, display: text};
    },
  };
};

const replyFor = type => type.envelope.reply;

const envelopeFields = type => {
  const e = type.envelope;
  const fields = [];
  if (e.signed === 'optional') {
    fields.push({
      key: 'signed',
      label: 'Sign the request',
      type: 'toggle',
      default: e.signedDefault !== false,
      help: 'Wallets accept unsigned requests only when every detail is an invoice, a gift card or a wallet backup.',
    });
  }
  if (e.signed !== 'never') {
    fields.push({
      key: 'signer',
      label: 'Signing identity',
      type: 'identity',
      default: 'auto',
      showIf: e.signed === 'optional' ? {signed: true} : undefined,
      help: 'The requesting service. Any identity this wallet can sign for.',
    });
  }
  if (e.auth === 'optional') {
    fields.push({
      key: 'includeAuth',
      label: 'Ask the user to sign in first',
      type: 'toggle',
      default: e.authDefault === true,
      help: 'Puts an authentication detail before this one.',
    });
  } else if (e.auth === 'required') {
    fields.push({
      key: 'authNote',
      label: 'Sign-in detail',
      type: 'locked',
      value: 'Included first',
      help: 'Wallets need a sign-in before this detail.',
    });
  }
  const withAuth = replyFor(type) === 'withAuth' ? {includeAuth: true} : undefined;
  if (replyFor(type) === 'always' || replyFor(type) === 'withAuth') {
    fields.push({
      key: 'responseMode',
      label: 'Send the reply',
      type: 'select',
      default: 'redirect',
      options: envelope.RESPONSE_MODES,
      showIf: withAuth,
      help: 'Verus Desktop only redirects to HTTPS or loopback addresses and only posts to public HTTPS addresses.',
    });
  }
  if (e.encryptReply === 'optional') {
    fields.push({
      key: 'encryptReply',
      label: 'Encrypt the reply',
      type: 'toggle',
      default: false,
      showIf: withAuth,
      help: 'Adds encryptResponseToAddress. The details arrive sealed to this tester’s reply address.',
    });
  } else if (e.encryptReply === 'required') {
    fields.push({
      key: 'encryptNote',
      label: 'Encrypt the reply',
      type: 'locked',
      value: 'Required',
      help: 'Wallets only release this data encrypted to the request’s reply address.',
    });
  }
  if (e.appScope) {
    fields.push({
      key: 'appScope',
      label: 'App or delegator identity',
      type: 'identity',
      allowNone: true,
      noneLabel: 'None',
      default: '',
      help: 'Sets appOrDelegatorID. Desktop requires the signer to be an identity in the user’s wallet.',
    });
  }
  return fields;
};

const resolveDefault = (field, ctx) => {
  if (field.type !== 'identity') return field.default;
  if (field.default === 'auto') return ctx.defaultIdentity || '';
  if (field.default === 'auto-update') {
    const preferred = chain.preferredIdentity(ctx.identities, {needsPrivateAddress: true});
    return preferred ? preferred.address : ctx.defaultIdentity || '';
  }
  return field.default || '';
};

const fieldsFor = (type, ctx) =>
  [...envelopeFields(type), ...type.fields].map(field => ({
    ...field,
    default: resolveDefault(field, ctx),
  }));

const catalog = async () => {
  const ctx = await makeContext();
  return {
    types: TYPES.map(type => ({
      id: type.id,
      title: type.title,
      group: type.group,
      icon: type.icon,
      summary: type.summary,
      about: type.about,
      format: type.format,
      needsPublicUrl: type.needsPublicUrl === true,
      envelopeKeys: envelopeFields(type).map(field => field.key),
      fields: fieldsFor(type, ctx),
    })),
  };
};

const visible = (field, values) =>
  !field.showIf ||
  Object.entries(field.showIf).every(([key, expected]) => values[key] === expected);

const normalizeOptions = (fields, raw, ctx) => {
  const values = {};
  const input = raw && typeof raw === 'object' ? raw : {};
  for (const field of fields) {
    if (field.type === 'locked') continue;
    const value = Object.prototype.hasOwnProperty.call(input, field.key) ? input[field.key] : field.default;
    switch (field.type) {
      case 'toggle':
        values[field.key] = value === true || value === 'true';
        break;
      case 'number': {
        const number = Number(value);
        if (!Number.isFinite(number) || number < (field.min ?? -Infinity) || number > (field.max ?? Infinity)) {
          throw new Error(`${field.label} must be a number from ${field.min} to ${field.max}.`);
        }
        values[field.key] = number;
        break;
      }
      case 'select':
        values[field.key] = field.options.some(option => option.value === value) ? value : field.default;
        break;
      case 'identity': {
        const address = String(value || '');
        if (address && !ctx.identities.some(id => id.address === address)) {
          throw new Error(`${field.label}: pick an identity from this wallet.`);
        }
        values[field.key] = address;
        break;
      }
      default:
        values[field.key] = String(value ?? '').slice(0, 20000);
    }
  }
  // Hidden fields fall back to their defaults so that, for example, a hidden signer is not used.
  for (const field of fields) {
    if (field.type !== 'locked' && !visible(field, values)) values[field.key] = field.default;
  }
  return values;
};

const deriveEnvelope = (type, options) => {
  const e = type.envelope;
  const signed = e.signed === 'required' || (e.signed === 'optional' && options.signed === true);
  const includeAuth = e.auth === 'required' || (e.auth === 'optional' && options.includeAuth === true);
  const reply = e.reply === 'always' || (e.reply === 'withAuth' && includeAuth);
  const encryptReply =
    e.encryptReply === 'required' || (e.encryptReply === 'optional' && reply && options.encryptReply === true);
  if (signed && !options.signer) throw new Error('Pick the identity that signs the request.');
  return {
    signed,
    signer: signed ? options.signer : null,
    includeAuth,
    responseMode: reply ? options.responseMode || 'redirect' : 'none',
    encryptReply,
    appScope: e.appScope ? options.appScope || null : null,
  };
};

const notesFor = (type, env, record, ctx) => {
  const notes = [];
  if (type.format === 'v2') {
    notes.push(
      'Verus Desktop opens verus:// links only with Experimental features turned on in its settings.'
    );
  }
  const mode = type.format === 'v1' ? record.options.v1Reply : env.responseMode;
  if (mode === 'redirect' || mode === 'post-and-redirect') {
    notes.push(
      `When the wallet answers, it opens your browser at ${ctx.localBase}/callback/${record.id} and the response appears below.`
    );
  }
  if (mode === 'post' || mode === 'webhook' || mode === 'redirect-public') {
    notes.push(`The wallet sends the response through ${ctx.publicUrl}.`);
  }
  return notes;
};

const createRequest = async (typeId, rawOptions) => {
  const type = TYPES_BY_ID.get(typeId);
  if (!type) throw Object.assign(new Error(`Unknown request type “${typeId}”.`), {status: 400});

  const ctx = await makeContext();
  const options = normalizeOptions(fieldsFor(type, ctx), rawOptions, ctx);
  const env = deriveEnvelope(type, options);
  ctx.envelope = env;

  const record = {
    id: newRecordId(),
    type: type.id,
    title: type.title,
    format: type.format,
    createdAt: Date.now(),
    chain: {name: ctx.chain.name, systemId: ctx.chain.systemId, testnet: ctx.chain.testnet, height: ctx.chain.height},
    options,
    envelope: env,
    responses: [],
  };

  const built = await type.build(ctx, options, record);
  let link;
  let checks;
  let qr;

  if (type.format === 'v1') {
    const request = await envelope.buildLoginConsentRequest(ctx, {
      signer: env.signer,
      challenge: built.loginChallenge,
    });
    link = request.toWalletDeeplinkUri();
    qr = await envelope.qrSvg(link);
    checks = await envelope.loginRequestChecks(ctx, request, link, {qr});
    record.request = {
      link,
      hex: request.toBuffer().toString('hex'),
      json: request.toJson(),
      challengeHash: request.challenge.toSha256().toString('hex'),
      challengeId: request.challenge.challenge_id,
    };
  } else {
    let details = built.details;
    let expect = built.expect;
    if (env.includeAuth) {
      const auth = authenticationDetail(ctx, built.authOptions || {});
      details = [auth.ordinal, ...details];
      expect = [auth.expect, ...expect];
    }
    const {request, requestId} = await envelope.buildGenericRequest(ctx, {
      details,
      signed: env.signed,
      signer: env.signer,
      responseMode: env.responseMode,
      encryptReply: env.encryptReply,
      appScope: env.appScope,
      recordId: record.id,
      bare: type.bare === true,
    });
    link = request.toWalletDeeplinkUri();
    qr = await envelope.qrSvg(link);
    checks = await envelope.genericRequestChecks(ctx, request, link, {qr});
    record.request = {
      link,
      hex: request.toBuffer().toString('hex'),
      json: request.toJson(),
      hash: request.getRawDataSha256().toString('hex'),
      requestId,
    };
    record.expect = expect;
    if (built.provisioning && !built.provisioning.challengeId) built.provisioning.challengeId = requestId;
  }

  if (built.provisioning) {
    record.provisioning = {...built.provisioning, decisions: [], events: []};
    if (!ctx.publicUrl) {
      checks.push(
        envelope.check(
          'warn',
          'The provisioning webhook is not public',
          'Verus Desktop only calls public HTTPS webhooks, so it will report that the secure provisioning session is unavailable. Set a public URL in Settings to complete provisioning.'
        )
      );
    }
  }
  if (env.encryptReply) record.replyAddress = ctx.reply.address;
  if (built.giftCard) {
    const {wif, ...card} = built.giftCard;
    record.giftCard = card;
  }
  if (built.invoice) record.invoice = built.invoice;
  if (env.signer) {
    const signer = ctx.identities.find(id => id.address === env.signer);
    record.signerName = signer ? signer.display : env.signer;
  }
  record.qr = qr;
  record.checks = checks;
  record.notes = notesFor(type, env, record, ctx);
  record.status = record.envelope.responseMode === 'none' && type.format === 'v2' ? 'created' : 'waiting';
  if (type.format === 'v1' && options.v1Reply === 'none') record.status = 'created';
  store.putRecord(record);
  return record;
};

module.exports = {TYPES, TYPES_BY_ID, catalog, createRequest, makeContext, P};
