// JSON-RPC client for the local Verus daemon.
const {RPC_URL, RPC_USER, RPC_PASSWORD} = require('./config');

class DaemonError extends Error {
  constructor(message, {code = null, method = null} = {}) {
    super(message);
    this.name = 'DaemonError';
    this.code = code;
    this.method = method;
  }
}

const authorization = `Basic ${Buffer.from(`${RPC_USER}:${RPC_PASSWORD}`).toString('base64')}`;
let nextId = 1;

const call = async (method, params = [], {timeoutMs = 30000} = {}) => {
  let response;
  try {
    response = await fetch(RPC_URL, {
      method: 'POST',
      headers: {'content-type': 'text/plain', authorization},
      body: JSON.stringify({jsonrpc: '1.0', id: nextId++, method, params}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error && error.name === 'TimeoutError';
    throw new DaemonError(
      timedOut
        ? `The daemon did not answer ${method} within ${Math.round(timeoutMs / 1000)} seconds.`
        : `Can't reach the Verus daemon at ${RPC_URL}. Is it running?`,
      {code: timedOut ? 'timeout' : 'unreachable', method}
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new DaemonError('The daemon rejected the RPC user name or password in .env.', {
      code: 'auth',
      method,
    });
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new DaemonError(`The daemon answered ${method} with HTTP ${response.status}.`, {
      code: 'http',
      method,
    });
  }

  if (body.error) {
    const message = String(body.error.message || 'Unknown error').trim();
    throw new DaemonError(`${method}: ${message}`, {code: body.error.code, method});
  }

  return body.result;
};

// Signs a 32-byte hash with an identity or R-address in the wallet. Nothing is broadcast.
const signHash = (address, hashHex) => call('signdata', [{address, datahash: hashHex}]);

const verifyHash = async (address, signatureBase64, hashHex) => {
  try {
    return (await call('verifyhash', [address, signatureBase64, hashHex])) === true;
  } catch {
    return false;
  }
};

module.exports = {call, signHash, verifyHash, DaemonError};
