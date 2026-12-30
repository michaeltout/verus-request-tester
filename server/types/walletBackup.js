const P = require('verus-typescript-primitives');

module.exports = {
  id: 'wallet-backup',
  title: 'Wallet backup',
  group: 'Not on Desktop',
  icon: 'archive',
  summary: 'A create-wallet-backup request, which Verus Desktop does not implement.',
  about:
    'An unsigned request with one create-wallet-backup detail. Verus Mobile handles it. Verus Desktop accepts it as unsigned and then fails with “Unknown detail type”, so use it to check how Desktop refuses it.',
  format: 'v2',
  envelope: {signed: 'never', auth: 'never', reply: 'never', encryptReply: 'never', appScope: false},
  fields: [],
  async build() {
    const detail = new P.CreateWalletBackupDetails();
    return {
      details: [new P.CreateWalletBackupDetailsOrdinalVDXFObject({data: detail})],
      expect: [{kind: 'wallet-backup'}],
    };
  },
};
