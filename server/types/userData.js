const BN = require('bn.js');
const P = require('verus-typescript-primitives');

const {compactI} = require('../envelope');
const {randomIAddress} = require('../util');

const CREDENTIAL_KEYS = {
  plainlogin: P.IDENTITY_CREDENTIAL_PLAINLOGIN,
  username: P.IDENTITY_CREDENTIAL_USERNAME,
};

const REQUEST_TYPES = {
  credential: P.UserDataRequestDetails.CREDENTIAL,
  attestation: P.UserDataRequestDetails.ATTESTATION,
  claim: P.UserDataRequestDetails.CLAIM,
};

const DATA_TYPES = {
  full: P.UserDataRequestDetails.FULL_DATA,
  partial: P.UserDataRequestDetails.PARTIAL_DATA,
  collection: P.UserDataRequestDetails.COLLECTION,
};

module.exports = {
  id: 'user-data',
  title: 'Saved credentials',
  group: 'Data',
  icon: 'key',
  summary: 'Ask for a login the user saved on their identity for this app.',
  about:
    'A user-data request for credentials scoped to the requesting app (the app scope, or else the signer). The reply must be encrypted to this tester’s reply address. Store a login first with the Identity update type, using the “Store a login for this app” change.',
  format: 'v2',
  envelope: {
    signed: 'required',
    auth: 'optional',
    authDefault: true,
    reply: 'always',
    encryptReply: 'required',
    appScope: true,
  },
  fields: [
    {
      key: 'credentialKey',
      label: 'Credential',
      type: 'select',
      default: 'plainlogin',
      options: [
        {value: 'plainlogin', label: 'Plain login (user name and password)'},
        {value: 'username', label: 'User name'},
      ],
    },
    {
      key: 'requestType',
      label: 'Request type',
      type: 'select',
      default: 'credential',
      options: [
        {value: 'credential', label: 'Credential'},
        {value: 'attestation', label: 'Attestation'},
        {value: 'claim', label: 'Claim'},
      ],
      help: 'Verus Mobile answers only credential requests.',
    },
    {
      key: 'dataType',
      label: 'Data type',
      type: 'select',
      default: 'full',
      options: [
        {value: 'full', label: 'Full data'},
        {value: 'partial', label: 'Partial data'},
        {value: 'collection', label: 'Collection'},
      ],
      help: 'Verus Mobile answers only full-data requests.',
    },
    {
      key: 'requestedSigner',
      label: 'Only this identity may answer',
      type: 'identity',
      allowNone: true,
      noneLabel: 'Any identity',
      default: '',
      help: 'Sets the detail’s signer field.',
    },
  ],
  async build(ctx, options) {
    const key = CREDENTIAL_KEYS[options.credentialKey];
    const requestId = randomIAddress();
    const data = {
      flags: new BN(0),
      requestType: REQUEST_TYPES[options.requestType],
      dataType: DATA_TYPES[options.dataType],
      searchDataKey: [{[key.vdxfid]: Buffer.from(key.qualifiedname.name, 'utf8')}],
      requestID: compactI(ctx, requestId),
    };
    if (options.requestedSigner) data.signer = compactI(ctx, options.requestedSigner);
    const detail = new P.UserDataRequestDetails(data);
    detail.setFlags();
    if (!detail.isValid()) throw new Error('The user data detail is not valid.');
    return {
      details: [new P.UserDataRequestOrdinalVDXFObject({data: detail})],
      expect: [{kind: 'user-data', requestId, credentialKey: key.vdxfid}],
    };
  },
};
