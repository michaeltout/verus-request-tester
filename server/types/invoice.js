const BN = require('bn.js');
const P = require('verus-typescript-primitives');

const {parseAmount, randomXAddress, satsToCoins} = require('../util');

const destinationFor = async (ctx, value) => {
  const text = String(value || '').trim() || ctx.envelope.signer || ctx.defaultIdentity;
  if (!text) throw new Error('Enter a destination address or identity.');
  if (/^R[1-9A-HJ-NP-Za-km-z]{25,40}$/.test(text)) {
    return {
      address: text,
      display: text,
      destination: new P.TransferDestination({
        type: P.DEST_PKH,
        destinationBytes: P.fromBase58Check(text).hash,
      }),
    };
  }
  let identity;
  try {
    identity = await ctx.resolveIdentity(text);
  } catch {
    throw new Error(`No identity or R-address found for “${text}”.`);
  }
  return {
    address: identity.address,
    display: identity.display,
    destination: new P.TransferDestination({
      type: P.DEST_ID,
      destinationBytes: P.fromBase58Check(identity.address).hash,
    }),
  };
};

module.exports = {
  id: 'invoice',
  title: 'VerusPay invoice',
  group: 'Payments',
  icon: 'doc-dollar',
  summary: 'Ask the wallet to pay an invoice.',
  about:
    'A VerusPay invoice detail. Verus Desktop pays invoices in the invoice’s own currency on this chain; conversion, other systems and burn invoices are not supported there yet. Paying sends no reply; use “Check for payment” below the request.',
  format: 'v2',
  envelope: {
    signed: 'optional',
    signedDefault: true,
    auth: 'optional',
    authDefault: false,
    reply: 'withAuth',
    encryptReply: 'optional',
    appScope: false,
  },
  fields: [
    {key: 'anyAmount', label: 'Payer picks the amount', type: 'toggle', default: false},
    {
      key: 'amount',
      label: 'Amount',
      type: 'text',
      default: '0.01',
      showIf: {anyAmount: false},
    },
    {
      key: 'currency',
      label: 'Currency',
      type: 'text',
      default: 'chain',
      help: 'A currency name or ID. Defaults to this chain’s own currency.',
    },
    {key: 'anyDestination', label: 'Payer picks the destination', type: 'toggle', default: false},
    {
      key: 'destination',
      label: 'Pay to',
      type: 'text',
      default: '',
      placeholder: 'The signing identity',
      showIf: {anyDestination: false},
      help: 'An identity or R-address. Empty pays the signing identity.',
    },
    {key: 'tagged', label: 'Tag the payment', type: 'toggle', default: false},
    {
      key: 'expiryBlocks',
      label: 'Expires after',
      type: 'number',
      unit: 'blocks',
      min: 0,
      max: 100000,
      default: 0,
      help: '0 means the invoice never expires.',
    },
  ],
  async build(ctx, options) {
    const currencyName = !options.currency || options.currency === 'chain' ? ctx.chain.name : options.currency;
    const currency = await ctx.resolveCurrency(currencyName);
    const amountSats = options.anyAmount ? 0n : parseAmount(options.amount);
    const destination = options.anyDestination ? null : await destinationFor(ctx, options.destination);
    const tag = options.tagged ? P.CompactXAddressObject.fromAddress(randomXAddress(), ctx.chain.name) : null;
    const expiryBlocks = Number(options.expiryBlocks);
    const expiryHeight =
      Number.isInteger(expiryBlocks) && expiryBlocks > 0 ? ctx.chain.height + expiryBlocks : null;

    const data = {
      amount: new BN(amountSats.toString()),
      requestedcurrencyid: currency.id,
    };
    if (destination) data.destination = destination.destination;
    if (tag) data.tag = tag;
    if (expiryHeight) data.expiryheight = new BN(expiryHeight);

    const detail = new P.VerusPayInvoiceDetails(data, P.VERUSPAY_VERSION_CURRENT);
    detail.setFlags({
      isTestnet: ctx.chain.testnet,
      acceptsAnyAmount: options.anyAmount === true,
      acceptsAnyDestination: options.anyDestination === true,
      expires: expiryHeight != null,
      isTagged: tag != null,
    });
    if (!detail.isValid()) throw new Error('The invoice is not valid.');

    return {
      details: [new P.VerusPayInvoiceDetailsOrdinalVDXFObject({data: detail})],
      expect: [{kind: 'invoice'}],
      invoice: {
        currencyId: currency.id,
        currencyName: currency.name,
        amount: options.anyAmount ? null : satsToCoins(amountSats),
        destination: destination ? destination.address : null,
        destinationName: destination ? destination.display : null,
        tag: tag ? tag.toXAddress() : null,
        expiryHeight,
        createdHeight: ctx.chain.height,
      },
    };
  },
};
