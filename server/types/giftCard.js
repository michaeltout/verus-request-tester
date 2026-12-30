const {createCard} = require('../giftcards');

module.exports = {
  id: 'gift-card',
  title: 'Gift card',
  group: 'Payments',
  icon: 'gift',
  summary: 'Create a gift card link, fund it, and claim it in the wallet.',
  about:
    'An unsigned request holding a spendable key, in the same format Verus Desktop and Verus Mobile create. Fund the card from this wallet after creating it, then open the link to claim it. The claim sends nothing back here; the card balance shows when it has been swept.',
  format: 'v2',
  envelope: {signed: 'never', auth: 'never', reply: 'never', encryptReply: 'never', appScope: false},
  bare: true,
  fields: [
    {
      key: 'password',
      label: 'Claim password',
      type: 'text',
      default: '',
      placeholder: 'None',
      help: 'Optional. Encrypts the key with PBKDF2 and AES-256-GCM, like both wallets.',
    },
    {
      key: 'fundAmount',
      label: 'Amount to fund',
      type: 'text',
      default: '0.01',
      help: 'Used by the Fund button after the card is created. A card of only this chain’s coin must hold more than 0.0001 to be claimable.',
    },
    {
      key: 'fundCurrency',
      label: 'Fund with',
      type: 'text',
      default: 'chain',
      help: 'A currency name or ID. A token card also needs at least 0.0002 of this chain’s coin for the claim fee.',
    },
  ],
  async build(ctx, options) {
    const {ordinal, card} = await createCard({
      password: String(options.password || ''),
      testnet: ctx.chain.testnet,
    });
    return {
      details: [ordinal],
      expect: [{kind: 'gift-card'}],
      giftCard: {...card, fundAmount: options.fundAmount, fundCurrency: options.fundCurrency},
    };
  },
};
