// Gift cards (spendable keys) in the format Verus Desktop and Verus Mobile create: 32 random bytes
// of BIP39 entropy, optionally sealed with a password, in an unsigned generic request.
const crypto = require('crypto');
const {promisify} = require('util');

const {secp256k1} = require('@noble/curves/secp256k1');
const bip39 = require('bip39');
const P = require('verus-typescript-primitives');

const daemon = require('./daemon');
const {R_ADDR_VERSION, WIF_VERSION, base58check, coinsToSats, hash160, satsToCoins, sha256} =
  require('./util');

const KDF_ITERS = 100000;
const pbkdf2 = promisify(crypto.pbkdf2);

// Desktop's seedToWif(mnemonic, 'vrsc', iguana = true): sha256 of the 24 words, clamped, as a
// compressed key. Checked against Desktop's own implementation by `pnpm check`.
const keysFromMnemonic = mnemonic => {
  const secret = sha256(Buffer.from(mnemonic, 'utf8'));
  secret[0] &= 248;
  secret[31] &= 127;
  secret[31] |= 64;
  const publicKey = Buffer.from(secp256k1.getPublicKey(secret, true));
  return {
    address: P.toBase58Check(hash160(publicKey), R_ADDR_VERSION),
    wif: base58check(WIF_VERSION, Buffer.concat([secret, Buffer.from([1])])),
  };
};

// salt (16) | iv (12) | ciphertext | tag (16), AES-256-GCM with a PBKDF2-SHA256 key.
const saltedEncrypt = async (password, data, iters) => {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = await pbkdf2(Buffer.from(password, 'utf8'), salt, iters, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([salt, iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]);
};

const saltedDecrypt = async (password, blob, iters) => {
  const key = await pbkdf2(Buffer.from(password, 'utf8'), blob.subarray(0, 16), iters, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, blob.subarray(16, 28));
  decipher.setAuthTag(blob.subarray(blob.length - 16));
  return Buffer.concat([decipher.update(blob.subarray(28, blob.length - 16)), decipher.final()]);
};

const createCard = async ({password = '', testnet}) => {
  const entropy = crypto.randomBytes(32);
  const mnemonic = bip39.entropyToMnemonic(entropy);
  const encrypted = password.length > 0;
  const data = encrypted ? await saltedEncrypt(password, entropy, KDF_ITERS) : entropy;

  const details = P.SpendableKeyDetails.fromJson({
    flags: 0,
    seedformat: P.SpendableKeyDetails.SEED_FORMAT_BIP39.toNumber(),
    encryptionformat: (encrypted
      ? P.SpendableKeyDetails.ENCRYPTION_FORMAT_SALTED_TAGGED_AES_256_GCM
      : P.SpendableKeyDetails.ENCRYPTION_FORMAT_NONE
    ).toNumber(),
    KDFIters: encrypted ? KDF_ITERS : 0,
    data: data.toString('hex'),
  });
  if (encrypted) {
    details.setEncrypted();
    details.setContainsKDFIters();
  }
  if (!details.isValid()) throw new Error('The gift card details are not valid.');

  const keys = keysFromMnemonic(mnemonic);
  return {
    ordinal: new P.SpendableKeyDetailsOrdinalVDXFObject({data: details}),
    card: {
      address: keys.address,
      mnemonic,
      wif: keys.wif,
      password: encrypted ? password : null,
      encrypted,
      testnet,
      fundings: [],
    },
  };
};

// What the card holds now, from the address index, plus what is still in the mempool.
const cardBalance = async (address, systemId) => {
  const utxos = (await daemon.call('getaddressutxos', [{addresses: [address], friendlynames: true}])) || [];
  const totals = new Map();
  const add = (currency, sats) => totals.set(currency, (totals.get(currency) || 0n) + sats);
  for (const utxo of utxos) {
    if (utxo.satoshis) add(systemId, BigInt(utxo.satoshis));
    for (const [currency, amount] of Object.entries(utxo.currencyvalues || {})) {
      add(currency, coinsToSats(amount));
    }
  }
  let mempool = [];
  try {
    mempool = (await daemon.call('getaddressmempool', [{addresses: [address]}])) || [];
  } catch {
    mempool = [];
  }
  const names = {};
  for (const utxo of utxos) Object.assign(names, utxo.currencynames || {});
  return {
    outputs: utxos.length,
    pending: mempool.length,
    balances: [...totals.entries()]
      .filter(([, sats]) => sats > 0n)
      .map(([currency, sats]) => ({currency, name: names[currency] || null, amount: satsToCoins(sats)})),
  };
};

const waitForOperation = async (opid, timeoutMs = 60000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [status] = (await daemon.call('z_getoperationstatus', [[opid]])) || [];
    if (status && status.status === 'success') return {status: 'sent', txid: status.result?.txid};
    if (status && (status.status === 'failed' || status.status === 'cancelled')) {
      return {status: 'failed', error: status.error?.message || status.status};
    }
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  return {status: 'pending'};
};

// Sends funds from any transparent address in this wallet to the card.
const fundCard = async (card, {amountSats, currency}) => {
  const opid = await daemon.call('sendcurrency', [
    '*',
    [{currency: currency.id, amount: Number(satsToCoins(amountSats)), address: card.address}],
  ]);
  const outcome = await waitForOperation(opid);
  return {
    at: Date.now(),
    opid,
    currency: currency.id,
    currencyName: currency.name,
    amount: satsToCoins(amountSats),
    ...outcome,
  };
};

module.exports = {KDF_ITERS, createCard, keysFromMnemonic, saltedDecrypt, cardBalance, fundCard};
