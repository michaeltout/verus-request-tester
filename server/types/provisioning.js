const P = require('verus-typescript-primitives');

const {compactI} = require('../envelope');

module.exports = {
  id: 'provisioning',
  title: 'Identity provisioning',
  group: 'Sign in',
  icon: 'person-plus',
  summary: 'Offer the user a new VerusID while they sign in.',
  about:
    'A sign-in request followed by a provision-identity detail. If the user asks for a new ID, Desktop posts a signed provisioning request to this tester’s webhook, which can register the ID on chain. Desktop only calls public HTTPS webhooks, so set a public URL in Settings first.',
  format: 'v2',
  envelope: {
    signed: 'required',
    auth: 'required',
    reply: 'always',
    encryptReply: 'optional',
    appScope: false,
  },
  needsPublicUrl: true,
  fields: [
    {
      key: 'parent',
      label: 'Register new IDs under',
      type: 'text',
      default: 'dudecoin',
      help: 'A currency or ID namespace. Sub-IDs of dudecoin cost no registration fee on testnet; a root VerusID costs 100 VRSCTEST.',
    },
    {
      key: 'serviceMode',
      label: 'This tester will',
      type: 'select',
      default: 'register',
      options: [
        {value: 'register', label: 'Register the identity on chain'},
        {value: 'pending', label: 'Reply “pending” and stop'},
        {value: 'fail', label: 'Reply “failed”'},
      ],
      help: 'Registering sends a name commitment and, a block later, the registration, paid from this wallet.',
    },
    {
      key: 'expiryMinutes',
      label: 'Sign-in expires after',
      type: 'number',
      unit: 'minutes',
      min: 0,
      max: 10080,
      default: 60,
    },
  ],
  async build(ctx, options, record) {
    const parent = await ctx.resolveNamespace(options.parent);
    // Without a public URL the webhook is local, which Desktop refuses: useful to test, but it
    // cannot complete.
    const webhook = `${ctx.publicUrl || ctx.localBase}/provision/${record.id}`;
    const detail = new P.ProvisionIdentityDetails({
      uri: P.RequestURI.fromUriString(webhook),
      systemID: compactI(ctx, ctx.chain.systemId),
      parentID: compactI(ctx, parent.id),
    });
    if (!detail.isValid()) throw new Error('The provision identity detail is not valid.');
    return {
      details: [new P.ProvisionIdentityDetailsOrdinalVDXFObject({data: detail})],
      expect: [{kind: 'provisioning', webhook}],
      // The challenge ID is the request ID, filled in once the envelope exists.
      provisioning: {mode: options.serviceMode, parent, webhook, challengeId: null},
      authOptions: {expiryMinutes: options.expiryMinutes},
    };
  },
};
