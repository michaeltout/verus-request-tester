const crypto = require('crypto');

const P = require('verus-typescript-primitives');

const I_ADDR_VERSION = 102;
const R_ADDR_VERSION = 60;
const X_ADDR_VERSION = 137;
const WIF_VERSION = 188;
const SATS = 100000000n;
const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/;
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

const randomIAddress = () => P.toBase58Check(crypto.randomBytes(20), I_ADDR_VERSION);
const randomXAddress = () => P.toBase58Check(crypto.randomBytes(20), X_ADDR_VERSION);
const newRecordId = () => crypto.randomBytes(8).toString('hex');

const sha256 = data => crypto.createHash('sha256').update(data).digest();
const hash160 = data => crypto.createHash('ripemd160').update(sha256(data)).digest();

// toBase58Check in primitives only takes 20-byte hashes; WIF keys need any payload.
const base58check = (version, payload) => {
  const body = Buffer.concat([Buffer.from([version]), payload]);
  const bytes = Buffer.concat([body, sha256(sha256(body)).subarray(0, 4)]);
  let value = BigInt(`0x${bytes.toString('hex')}`);
  let out = '';
  while (value > 0n) {
    out = BASE58[Number(value % 58n)] + out;
    value /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    out = `1${out}`;
  }
  return out;
};

const parseAmount = (value, label = 'Amount') => {
  const text = String(value ?? '').trim();
  if (!AMOUNT_PATTERN.test(text)) {
    throw new Error(`${label} must be a number with up to 8 decimal places.`);
  }
  const [whole, fraction = ''] = text.split('.');
  const sats = BigInt(whole) * SATS + BigInt(fraction.padEnd(8, '0'));
  if (sats <= 0n) throw new Error(`${label} must be more than 0.`);
  return sats;
};

const satsToCoins = sats => {
  const value = BigInt(sats);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const text = `${abs / SATS}.${(abs % SATS).toString().padStart(8, '0')}`.replace(/\.?0+$/, '');
  return negative ? `-${text}` : text;
};

// Daemon JSON amounts are decimal coins; converts them exactly, without floating point.
const coinsToSats = value => {
  const text = typeof value === 'number' ? value.toFixed(8) : String(value);
  const match = /^(-?)(\d+)(?:\.(\d{1,8}))?$/.exec(text.trim());
  if (!match) throw new Error(`Unexpected amount from the daemon: ${text}`);
  const sats = BigInt(match[2]) * SATS + BigInt((match[3] || '').padEnd(8, '0'));
  return match[1] ? -sats : sats;
};

const nowSeconds = () => Math.floor(Date.now() / 1000);

const isLoopbackHost = hostHeader => {
  if (typeof hostHeader !== 'string') return false;
  const host = hostHeader.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host === '::1' || /^127(?:\.\d{1,3}){3}$/.test(host);
};

const readBody = (req, limit = 1024 * 1024) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request body is too large.'), {status: 413}));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

const errorMessage = error => (error instanceof Error ? error.message : String(error));

module.exports = {
  I_ADDR_VERSION,
  R_ADDR_VERSION,
  X_ADDR_VERSION,
  WIF_VERSION,
  SATS,
  randomIAddress,
  randomXAddress,
  newRecordId,
  sha256,
  hash160,
  base58check,
  parseAmount,
  satsToCoins,
  coinsToSats,
  nowSeconds,
  isLoopbackHost,
  readBody,
  errorMessage,
};
