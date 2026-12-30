const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT, '.env');

if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const env = name => (process.env[name] || '').trim();

const resolveOptionalPath = value => (value ? path.resolve(ROOT, value) : '');

module.exports = Object.freeze({
  ROOT,
  DATA_DIR: env('TESTER_DATA_DIR') ? path.resolve(ROOT, env('TESTER_DATA_DIR')) : path.join(ROOT, 'data'),
  PUBLIC_DIR: path.join(ROOT, 'public'),
  HOST: env('HOST') || '127.0.0.1',
  PORT: Number(env('PORT') || 4747),
  RPC_URL: env('VERUS_RPC_URL') || 'http://127.0.0.1:18843',
  RPC_USER: env('VERUS_RPC_USER'),
  RPC_PASSWORD: env('VERUS_RPC_PASSWORD'),
  // An HTTPS address that forwards to this app, for webhooks and provisioning. Can also be set in
  // the app's Settings; the value saved there wins.
  PUBLIC_URL: env('PUBLIC_URL'),
  // Optional: a Verus Mobile checkout with node_modules, to also check requests with its library.
  VERUS_MOBILE_PATH: resolveOptionalPath(env('VERUS_MOBILE_PATH')),
});
