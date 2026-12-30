// Optional: checks requests with the verusid-ts-client inside a local Verus Mobile checkout, the
// library Mobile uses to admit a request. Enabled by VERUS_MOBILE_PATH in .env.
const path = require('path');

const {RPC_PASSWORD, RPC_URL, RPC_USER, VERUS_MOBILE_PATH} = require('./config');
const {errorMessage} = require('./util');

let loaded;

const load = () => {
  if (loaded !== undefined) return loaded;
  loaded = null;
  if (!VERUS_MOBILE_PATH) return loaded;
  try {
    const modules = path.join(VERUS_MOBILE_PATH, 'node_modules');
    loaded = {
      VerusIdInterface: require(path.join(modules, 'verusid-ts-client')).VerusIdInterface,
      primitives: require(path.join(modules, 'verus-typescript-primitives')),
    };
  } catch (error) {
    console.warn(`Verus Mobile library check is off: ${errorMessage(error)}`);
  }
  return loaded;
};

const client = (lib, systemId) =>
  new lib.VerusIdInterface(systemId, RPC_URL, {auth: {username: RPC_USER, password: RPC_PASSWORD}});

// Returns null when the check is off, otherwise {structure, signature, error}.
const checkGenericRequest = async (chain, buffer) => {
  const lib = load();
  if (!lib) return null;
  try {
    const request = new lib.primitives.GenericRequest();
    request.fromBuffer(buffer);
    const structure = lib.VerusIdInterface.validateUnsignedGenericRequest(request);
    const signature = request.isSigned()
      ? await client(lib, chain.systemId).verifyGenericRequest(request)
      : null;
    return {structure, signature, error: null};
  } catch (error) {
    return {structure: false, signature: false, error: errorMessage(error)};
  }
};

const checkLoginConsentRequest = async (chain, json) => {
  const lib = load();
  if (!lib) return null;
  try {
    const request = new lib.primitives.LoginConsentRequest(json);
    const signature = await client(lib, chain.systemId).verifyLoginConsentRequest(request);
    return {structure: true, signature, error: null};
  } catch (error) {
    return {structure: false, signature: false, error: errorMessage(error)};
  }
};

module.exports = {
  enabled: () => load() !== null,
  checkGenericRequest,
  checkLoginConsentRequest,
};
