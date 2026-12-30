// Looks for payments to an invoice's destination since the invoice was created. The daemon does
// not index payments by their tag, so each paying output is read to see which tag it carries.
const daemon = require('./daemon');
const {coinsToSats, satsToCoins} = require('./util');

const amountIn = (entry, currencyId, systemId) => {
  if (currencyId === systemId) return BigInt(entry.satoshis || 0);
  const values = entry.currencyvalues || {};
  return values[currencyId] != null ? coinsToSats(values[currencyId]) : 0n;
};

const tagOf = async (txid, index, cache) => {
  if (!cache.has(txid)) {
    try {
      cache.set(txid, await daemon.call('getrawtransaction', [txid, 1]));
    } catch {
      cache.set(txid, null);
    }
  }
  const output = cache.get(txid)?.vout?.[index];
  return output?.scriptPubKey?.vdxftag || null;
};

const paymentsTo = async (address, invoice, systemId, height) => {
  const deltas =
    (await daemon.call('getaddressdeltas', [
      {addresses: [address], start: invoice.createdHeight, end: height + 1},
    ])) || [];
  let mempool = [];
  try {
    mempool = (await daemon.call('getaddressmempool', [{addresses: [address]}])) || [];
  } catch {
    mempool = [];
  }
  const cache = new Map();
  const payments = [];
  for (const [entries, confirmed] of [[deltas, true], [mempool, false]]) {
    for (const entry of entries) {
      const sats = amountIn(entry, invoice.currencyId, systemId);
      if (sats <= 0n) continue;
      payments.push({
        txid: entry.txid,
        height: confirmed ? entry.height : null,
        sats,
        tag: await tagOf(entry.txid, entry.index, cache),
      });
    }
  }
  return payments;
};

const checkPayment = async record => {
  const invoice = record.invoice;
  if (!invoice.destination) {
    return {
      status: 'unknown',
      message: 'The payer chooses where to pay this invoice, and the daemon cannot look payments up by tag, so the tester cannot find the payment.',
      payments: [],
    };
  }
  const info = await daemon.call('getinfo');
  const height = Math.max(info.blocks, info.longestchain || 0);
  const found = await paymentsTo(invoice.destination, invoice, record.chain.systemId, height);
  // A tagged invoice is only paid by payments that carry its tag.
  const counted = invoice.tag ? found.filter(payment => payment.tag === invoice.tag) : found;
  const total = counted.reduce((sum, payment) => sum + payment.sats, 0n);
  const expected = invoice.amount ? coinsToSats(invoice.amount) : null;

  let status = 'unpaid';
  if (counted.length > 0) {
    status = expected == null || total >= expected ? 'paid' : 'partial';
    if (counted.every(payment => payment.height == null)) status = 'pending';
  }
  const untagged = invoice.tag ? found.length - counted.length : 0;
  const messages = {
    paid: invoice.tag ? 'Received with this invoice’s tag since the invoice was created.' : 'Received since the invoice was created.',
    pending: 'A payment is in the mempool.',
    partial: 'Less than the invoice amount has arrived.',
    unpaid: 'Nothing has arrived since the invoice was created.',
  };
  return {
    status,
    total: satsToCoins(total),
    currency: invoice.currencyName,
    payments: found.map(payment => ({
      txid: payment.txid,
      amount: satsToCoins(payment.sats),
      height: payment.height,
      tag: payment.tag,
      matchesTag: invoice.tag ? payment.tag === invoice.tag : null,
    })),
    message:
      messages[status] +
      (untagged > 0 ? ` ${untagged} other payment(s) to this destination do not carry the tag, so they are not counted.` : ''),
  };
};

module.exports = {checkPayment};
