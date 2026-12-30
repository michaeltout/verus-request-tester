const crypto = require('crypto');

const P = require('verus-typescript-primitives');

const {compactI} = require('../envelope');
const {randomIAddress} = require('../util');

const STRING_TYPE = 'vrsc::data.type.string';

const noteKey = signer => `${signer.namespace}::tester.note`;

const noteChange = (signer, text) => ({
  contentmultimap: {[noteKey(signer)]: [{[STRING_TYPE]: text}]},
});

const credentialChange = (scope, username, password) => ({
  contentmultimap: {
    'vrsc::identity.credential': [
      {
        'vrsc::data.type.object.credential': {
          version: P.Credential.VERSION_CURRENT.toNumber(),
          credentialkey: P.IDENTITY_CREDENTIAL_PLAINLOGIN.vdxfid,
          credential: [username, password],
          scopes: [scope],
          label: 'Verus Request Tester',
        },
      },
    ],
  },
});

module.exports = {
  id: 'identity-update',
  title: 'Identity update',
  group: 'Identity',
  icon: 'person-text',
  summary: 'Ask the user to change one of their VerusIDs on chain.',
  about:
    'An identity update detail naming a wallet identity and the change to make. The wallet broadcasts the update and answers with its transaction ID. Content keys must be known VDXF keys or sit in the signer’s namespace.',
  format: 'v2',
  envelope: {
    signed: 'required',
    auth: 'optional',
    authDefault: false,
    reply: 'always',
    encryptReply: 'optional',
    appScope: true,
  },
  fields: [
    {
      key: 'target',
      label: 'Identity to update',
      type: 'identity',
      default: 'auto-update',
      help: 'Verus Desktop only updates single-signature identities that have a private address.',
    },
    {
      key: 'change',
      label: 'Change',
      type: 'select',
      default: 'note',
      options: [
        {value: 'note', label: 'Add a note in the signer’s namespace'},
        {value: 'credential', label: 'Store a login for this app'},
        {value: 'custom', label: 'Custom identity JSON'},
      ],
    },
    {
      key: 'noteText',
      label: 'Note',
      type: 'text',
      default: 'Hello from Verus Request Tester',
      showIf: {change: 'note'},
      help: 'Written under “<signer>::tester.note” as a string.',
    },
    {
      key: 'username',
      label: 'User name',
      type: 'text',
      default: 'tester',
      showIf: {change: 'credential'},
    },
    {
      key: 'password',
      label: 'Password',
      type: 'text',
      default: '',
      placeholder: 'Generated for you',
      showIf: {change: 'credential'},
      help: 'Scoped to the app scope, or else the signer, so a Saved credentials request from the same signer can read it back.',
    },
    {
      key: 'customJson',
      label: 'Identity JSON',
      type: 'textarea',
      rows: 8,
      default: '',
      placeholder: '{\n  "contentmultimap": {\n    "alice.VRSCTEST::profile.bio": [{"vrsc::data.type.string": "Hi"}]\n  }\n}',
      showIf: {change: 'custom'},
      help: 'The fields to change, as in updateidentity. The name and parent of the identity above are added for you.',
    },
    {
      key: 'expiryBlocks',
      label: 'Expires after',
      type: 'number',
      unit: 'blocks',
      min: 0,
      max: 100000,
      default: 20,
      help: '0 leaves out the expiry height. Verus Mobile needs at least 4 blocks.',
    },
    {
      key: 'includeSystem',
      label: 'Name the system',
      type: 'toggle',
      default: true,
      help: 'Sets the detail’s system ID to this chain.',
    },
  ],
  async build(ctx, options) {
    const target = ctx.identities.find(id => id.address === options.target);
    if (!target) throw new Error('Pick an identity from this wallet to update.');
    const signer = ctx.identities.find(id => id.address === ctx.envelope.signer);

    let change;
    if (options.change === 'note') {
      if (!signer) throw new Error('The signer must be an identity in this wallet.');
      if (P.getDataKey(noteKey(signer)).namespace !== signer.address) {
        throw new Error(`Can't build a key in ${signer.display}'s namespace; use Custom identity JSON.`);
      }
      change = noteChange(signer, String(options.noteText || '').trim() || 'Hello');
    } else if (options.change === 'credential') {
      const password = options.password
        ? String(options.password)
        : crypto.randomBytes(9).toString('base64url');
      change = credentialChange(
        ctx.envelope.appScope || ctx.envelope.signer,
        String(options.username || 'tester'),
        password
      );
    } else {
      try {
        change = JSON.parse(options.customJson || '{}');
      } catch (error) {
        throw new Error(`Identity JSON is not valid JSON: ${error.message}`);
      }
      if (change == null || typeof change !== 'object' || Array.isArray(change)) {
        throw new Error('Identity JSON must be an object.');
      }
    }

    const identityJson = {...change, name: target.name};
    if (!target.isRoot) identityJson.parent = target.parent;

    const requestId = randomIAddress();
    const detailsJson = {requestid: compactI(ctx, requestId).toJson()};
    if (options.includeSystem) detailsJson.systemid = ctx.chain.systemId;
    const expiryBlocks = Number(options.expiryBlocks);
    let expiryHeight = null;
    if (Number.isInteger(expiryBlocks) && expiryBlocks > 0) {
      expiryHeight = ctx.chain.height + expiryBlocks;
      detailsJson.expiryheight = String(expiryHeight);
    }

    let detail;
    try {
      detail = P.IdentityUpdateRequestDetails.fromCLIJson(identityJson, detailsJson);
    } catch (error) {
      throw new Error(`The identity change could not be encoded: ${error.message}`);
    }
    return {
      details: [new P.IdentityUpdateRequestOrdinalVDXFObject({data: detail})],
      expect: [
        {
          kind: 'identity-update',
          requestId,
          target: target.address,
          targetName: target.display,
          expiryHeight,
          change: identityJson,
        },
      ],
    };
  },
};
