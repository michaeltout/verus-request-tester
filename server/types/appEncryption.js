const BN = require('bn.js');
const P = require('verus-typescript-primitives');

const {compactI} = require('../envelope');
const {randomIAddress} = require('../util');

const MAX_INDEX = 2147483647;

module.exports = {
  id: 'app-encryption',
  title: 'App encryption keys',
  group: 'Data',
  icon: 'lock',
  summary: 'Ask the wallet to derive this app’s encryption keys for the user.',
  about:
    'A sign-in followed by an app-encryption detail. The wallet derives keys for the pair (user identity, app scope) and seals them to this tester’s reply address. The tester decrypts them when the reply arrives.',
  format: 'v2',
  envelope: {
    signed: 'required',
    auth: 'required',
    reply: 'always',
    encryptReply: 'optional',
    appScope: true,
  },
  fields: [
    {
      key: 'derivationNumber',
      label: 'Key number',
      type: 'number',
      min: 0,
      max: MAX_INDEX,
      default: 0,
      help: 'The derivation number, 0 to 2,147,483,647.',
    },
    {
      key: 'returnSpendingKey',
      label: 'Include the spending key',
      type: 'toggle',
      default: false,
    },
    {
      key: 'includeDerivationId',
      label: 'Add a derivation ID',
      type: 'toggle',
      default: false,
      help: 'Verus Mobile derives a second, nested key. Verus Desktop refuses these requests.',
    },
    {
      key: 'derivationId',
      label: 'Derivation ID',
      type: 'identity',
      default: 'auto',
      showIf: {includeDerivationId: true},
    },
  ],
  async build(ctx, options) {
    const derivationNumber = Number(options.derivationNumber);
    if (!Number.isInteger(derivationNumber) || derivationNumber < 0 || derivationNumber > MAX_INDEX) {
      throw new Error('Key number must be a whole number from 0 to 2,147,483,647.');
    }
    const requestId = randomIAddress();
    let flags = new BN(0);
    if (options.returnSpendingKey) flags = flags.or(P.AppEncryptionRequestDetails.FLAG_RETURN_ESK);
    const data = {
      flags,
      encryptResponseToAddress: P.SaplingPaymentAddress.fromAddressString(ctx.reply.address),
      derivationNumber: new BN(derivationNumber),
      requestID: compactI(ctx, requestId),
    };
    if (options.includeDerivationId && options.derivationId) {
      data.derivationID = compactI(ctx, options.derivationId);
    }
    const detail = new P.AppEncryptionRequestDetails(data);
    detail.setFlags();
    if (!detail.isValid()) throw new Error('The app encryption detail is not valid.');
    return {
      details: [new P.AppEncryptionRequestOrdinalVDXFObject({data: detail})],
      expect: [
        {
          kind: 'app-encryption',
          requestId,
          derivationNumber,
          returnSpendingKey: options.returnSpendingKey === true,
        },
      ],
    };
  },
};
