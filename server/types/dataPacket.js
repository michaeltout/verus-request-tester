const BN = require('bn.js');
const P = require('verus-typescript-primitives');

const {compactI} = require('../envelope');
const {randomIAddress} = require('../util');

const lines = text =>
  String(text || '')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

// The bytes a wallet signs for each item: text as UTF-8, a data descriptor serialized.
const itemBytes = item =>
  typeof item === 'string' ? Buffer.from(item, 'utf8') : Buffer.from(item.toBuffer());

module.exports = {
  id: 'data-packet',
  title: 'Data packet signing',
  group: 'Data',
  icon: 'signature',
  summary: 'Ask the user to sign items and agree to statements.',
  about:
    'A data packet detail with text items, an optional JSON data descriptor and statements. The wallet signs each item and each statement with the user’s identity; this tester verifies every signature.',
  format: 'v2',
  envelope: {
    signed: 'required',
    auth: 'optional',
    authDefault: true,
    reply: 'always',
    encryptReply: 'optional',
    appScope: true,
  },
  fields: [
    {
      key: 'textItems',
      label: 'Text to sign',
      type: 'textarea',
      rows: 3,
      default: 'Hello from Verus Request Tester',
      help: 'One item per line.',
    },
    {
      key: 'includeJson',
      label: 'Add a JSON document',
      type: 'toggle',
      default: true,
      help: 'Adds a data descriptor labelled tester.json.',
    },
    {
      key: 'statements',
      label: 'Statements',
      type: 'textarea',
      rows: 2,
      default: 'I agree to the Verus Request Tester terms.',
      help: 'One statement per line. Leave empty for none.',
    },
    {
      key: 'forUsersSignature',
      label: 'For the user’s signature',
      type: 'toggle',
      default: true,
      help: 'Verus Mobile requires this flag.',
    },
    {
      key: 'forTransmittal',
      label: 'For transmittal to the user',
      type: 'toggle',
      default: false,
      help: 'Verus Mobile refuses packets with this flag.',
    },
  ],
  async build(ctx, options) {
    const signableObjects = lines(options.textItems);
    if (options.includeJson) {
      signableObjects.push(
        new P.DataDescriptor({
          objectdata: Buffer.from(
            JSON.stringify({app: 'Verus Request Tester', createdAt: new Date().toISOString()}),
            'utf8'
          ),
          label: 'tester.json',
          mimeType: 'application/json',
        })
      );
    }
    if (signableObjects.length === 0) throw new Error('Add at least one item to sign.');
    const statements = lines(options.statements);

    let flags = new BN(0);
    if (options.forUsersSignature) flags = flags.or(P.DataPacketRequestDetails.FLAG_FOR_USERS_SIGNATURE);
    if (options.forTransmittal) flags = flags.or(P.DataPacketRequestDetails.FLAG_FOR_TRANSMITTAL_TO_USER);

    const requestId = randomIAddress();
    const detail = new P.DataPacketRequestDetails({
      flags,
      signableObjects,
      statements: statements.length > 0 ? statements : undefined,
      requestID: compactI(ctx, requestId),
    });
    if (!detail.isValid()) throw new Error('The data packet detail is not valid.');

    const items = [
      ...signableObjects.map((item, index) => ({
        label:
          typeof item === 'string' ? `Text ${index + 1}` : `Document “${item.label || 'untitled'}”`,
        hex: itemBytes(item).toString('hex'),
      })),
      ...statements.map((text, index) => ({
        label: `Statement ${index + 1}`,
        hex: Buffer.from(text, 'utf8').toString('hex'),
      })),
    ];
    return {
      details: [new P.DataPacketRequestOrdinalVDXFObject({data: detail})],
      expect: [{kind: 'data-packet', requestId, items}],
    };
  },
};
