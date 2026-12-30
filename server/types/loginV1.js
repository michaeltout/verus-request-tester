const P = require('verus-typescript-primitives');

const {requirePublicUrl} = require('../envelope');
const {nowSeconds, randomIAddress} = require('../util');

module.exports = {
  id: 'login-v1',
  title: 'Login (v1)',
  group: 'Sign in',
  icon: 'clock-person',
  summary: 'The legacy LoginConsentRequest, opened through the wallet’s x-callback-url link.',
  about:
    'A signed v1 login request. Desktop opens it without the Experimental features setting. With a redirect reply, Desktop sends the browser back here with the signed LoginConsentResponse.',
  format: 'v1',
  envelope: {signed: 'required', auth: 'never', reply: 'v1', encryptReply: 'never', appScope: false},
  fields: [
    {
      key: 'permissions',
      label: 'Requested access',
      type: 'select',
      default: 'view',
      options: [
        {value: 'view', label: 'View identity'},
        {value: 'view-credential', label: 'View identity and saved login'},
      ],
      help: 'Adding the saved-login permission tests the credential path for v1 requests.',
    },
    {
      key: 'subject',
      label: 'Suggested identity',
      type: 'identity',
      allowNone: true,
      noneLabel: 'None',
      default: '',
      help: 'Adds a subject. Desktop then offers only this identity, if it is in the wallet.',
    },
    {
      key: 'v1Reply',
      label: 'Send the reply',
      type: 'select',
      default: 'redirect',
      options: [
        {value: 'redirect', label: 'Redirect the browser to this app'},
        {value: 'webhook', label: 'POST to the public URL (webhook)'},
        {value: 'none', label: 'Don’t ask for a reply'},
      ],
    },
    {
      key: 'offerProvisioning',
      label: 'Offer a new VerusID',
      type: 'toggle',
      default: false,
      help: 'Adds a provisioning webhook. Desktop only calls public HTTPS webhooks, so this needs a public URL.',
    },
    {
      key: 'provisionParent',
      label: 'Register new IDs under',
      type: 'text',
      default: 'dudecoin',
      showIf: {offerProvisioning: true},
      help: 'A currency or ID namespace. Sub-IDs of dudecoin cost no registration fee on testnet.',
    },
    {
      key: 'provisionMode',
      label: 'This tester will',
      type: 'select',
      default: 'register',
      showIf: {offerProvisioning: true},
      options: [
        {value: 'register', label: 'Register the identity on chain'},
        {value: 'pending', label: 'Reply “pending” and stop'},
        {value: 'fail', label: 'Reply “failed”'},
      ],
    },
  ],
  async build(ctx, options, record) {
    const permissions = [new P.RequestedPermission(P.IDENTITY_VIEW.vdxfid)];
    if (options.permissions === 'view-credential') {
      permissions.push(new P.RequestedPermission(P.IDENTITY_CREDENTIAL_PLAINLOGIN.vdxfid));
    }

    const challengeId = randomIAddress();
    const challenge = {
      challenge_id: challengeId,
      requested_access: permissions,
      created_at: nowSeconds(),
    };

    if (options.v1Reply === 'redirect') {
      challenge.redirect_uris = [
        new P.RedirectUri(
          `${ctx.localBase}/callback/${record.id}`,
          P.LOGIN_CONSENT_REDIRECT_VDXF_KEY.vdxfid
        ),
      ];
    } else if (options.v1Reply === 'webhook') {
      challenge.redirect_uris = [
        new P.RedirectUri(
          `${requirePublicUrl(ctx, 'A webhook reply')}/webhook/${record.id}`,
          P.LOGIN_CONSENT_WEBHOOK_VDXF_KEY.vdxfid
        ),
      ];
    }

    if (options.subject) {
      challenge.subject = [new P.Subject(options.subject, P.ID_ADDRESS_VDXF_KEY.vdxfid)];
    }

    let provisioning = null;
    if (options.offerProvisioning) {
      const parent = await ctx.resolveNamespace(options.provisionParent);
      const webhook = `${ctx.publicUrl || ctx.localBase}/provision/${record.id}`;
      challenge.provisioning_info = [
        new P.ProvisioningInfo(webhook, P.LOGIN_CONSENT_ID_PROVISIONING_WEBHOOK_VDXF_KEY.vdxfid),
        new P.ProvisioningInfo(ctx.chain.systemId, P.ID_SYSTEMID_VDXF_KEY.vdxfid),
        new P.ProvisioningInfo(parent.id, P.ID_PARENT_VDXF_KEY.vdxfid),
      ];
      provisioning = {
        mode: options.provisionMode,
        challengeId,
        parent,
        webhook,
      };
    }

    return {
      loginChallenge: new P.LoginConsentChallenge(challenge),
      expect: [{kind: 'login-v1', challengeId}],
      provisioning,
    };
  },
};
