const BN = require('bn.js');
const P = require('verus-typescript-primitives');

const {compactI} = require('../envelope');
const {nowSeconds, randomIAddress} = require('../util');

// The sign-in detail, also put first in requests whose other details need a signed-in user.
const authenticationDetail = (ctx, {expiryMinutes = 60, requiredIdentity = ''} = {}) => {
  const requestId = randomIAddress();
  const data = {requestID: compactI(ctx, requestId)};
  const minutes = Number(expiryMinutes);
  let expiryTime = null;
  if (Number.isFinite(minutes) && minutes > 0) {
    expiryTime = nowSeconds() + Math.round(minutes * 60);
    data.expiryTime = new BN(expiryTime);
  }
  if (requiredIdentity) {
    data.recipientConstraints = [P.RecipientConstraint.requiredIDFromAddress(requiredIdentity)];
  }
  const detail = new P.AuthenticationRequestDetails(data);
  detail.setFlags();
  if (!detail.isValid()) throw new Error('The authentication detail is not valid.');
  return {
    ordinal: new P.AuthenticationRequestOrdinalVDXFObject({data: detail}),
    expect: {kind: 'authentication', requestId, expiryTime, requiredIdentity: requiredIdentity || null},
  };
};

module.exports = {
  authenticationDetail,
  type: {
    id: 'authentication',
    title: 'Authentication',
    group: 'Sign in',
    icon: 'person',
    summary: 'Ask the wallet to sign in with one of its VerusIDs.',
    about:
      'A v2 generic request with one authentication detail. The wallet answers with a signed response naming the identity the user picked.',
    format: 'v2',
    envelope: {
      signed: 'required',
      auth: 'self',
      reply: 'always',
      encryptReply: 'optional',
      appScope: true,
    },
    fields: [
      {
        key: 'expiryMinutes',
        label: 'Expires after',
        type: 'number',
        unit: 'minutes',
        min: 0,
        max: 10080,
        default: 60,
        help: '0 leaves out the expiry time.',
      },
      {
        key: 'requiredIdentity',
        label: 'Only this identity may answer',
        type: 'identity',
        allowNone: true,
        noneLabel: 'Any identity',
        default: '',
        help: 'Adds a required-ID recipient constraint.',
      },
    ],
    async build(ctx, options) {
      const auth = authenticationDetail(ctx, options);
      return {details: [auth.ordinal], expect: [auth.expect]};
    },
  },
};
