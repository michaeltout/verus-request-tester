// What the tester knows about the daemon: chain, wallet identities, currencies and its reply address.
const daemon = require('./daemon');
const store = require('./store');

const IDENTITY_CACHE_MS = 20000;
const parentNames = new Map();
let identityCache = null;
let replyKeys = null;

const getChain = async () => {
  const info = await daemon.call('getinfo');
  return {
    name: info.name,
    systemId: info.chainid,
    testnet: info.testnet === true,
    blocks: info.blocks,
    height: Math.max(info.blocks || 0, info.longestchain || 0),
    synced: info.longestchain > 0 && info.blocks >= info.longestchain,
    version: info.VRSCversion || String(info.version),
    connections: info.connections,
  };
};

// The parent's short name, as Desktop and Mobile display sub-IDs ("name.parent@").
const parentName = async (parentId, chain) => {
  if (!parentId || parentId === chain.systemId) return null;
  if (!parentNames.has(parentId)) {
    let name = parentId;
    try {
      const currency = await daemon.call('getcurrency', [parentId]);
      name = currency.fullyqualifiedname || currency.name || parentId;
    } catch {
      try {
        const identity = await daemon.call('getidentity', [parentId]);
        name = (identity.fullyqualifiedname || identity.identity.name).replace(/@$/, '');
      } catch {
        // Keep the i-address.
      }
    }
    parentNames.set(parentId, name.replace(new RegExp(`\\.${chain.name}$`, 'i'), ''));
  }
  return parentNames.get(parentId);
};

const describeIdentity = async (entry, chain) => {
  const identity = entry.identity;
  const parent = await parentName(identity.parent, chain);
  const shortName = parent ? `${identity.name}.${parent}` : identity.name;
  const singleSig =
    identity.minimumsignatures === 1 && (identity.primaryaddresses || []).length === 1;
  return {
    address: identity.identityaddress,
    name: identity.name,
    display: `${shortName}@`,
    // The namespace of a key such as "alice.VRSCTEST::app.note". Key namespaces have no implied root
    // system, so "alice::app.note" would belong to a different identity.
    namespace: `${shortName}.${chain.name}`,
    parent: identity.parent,
    isRoot: identity.parent === chain.systemId,
    status: entry.status,
    canSign: entry.cansignfor === true,
    canSpend: entry.canspendfor === true,
    primaryAddresses: identity.primaryaddresses || [],
    minimumSignatures: identity.minimumsignatures,
    privateAddress: identity.privateaddress || null,
    revocationAuthority: identity.revocationauthority,
    recoveryAuthority: identity.recoveryauthority,
    singleSig,
    flags: identity.flags,
  };
};

const getIdentities = async ({force = false} = {}) => {
  if (!force && identityCache && Date.now() - identityCache.at < IDENTITY_CACHE_MS) {
    return identityCache.list;
  }
  const chain = await getChain();
  const entries = (await daemon.call('listidentities', [true, true, false])) || [];
  const list = [];
  for (const entry of entries) {
    if (entry && entry.identity) list.push(await describeIdentity(entry, chain));
  }
  list.sort((a, b) => a.display.localeCompare(b.display, undefined, {sensitivity: 'base'}));
  identityCache = {at: Date.now(), list};
  return list;
};

const usable = identity => identity.status === 'active' && identity.canSign;

// The signer a default request uses: a root, single-signature identity this wallet controls.
const preferredIdentity = (identities, {needsPrivateAddress = false} = {}) => {
  const score = id =>
    (usable(id) ? 8 : 0) +
    (id.singleSig ? 4 : 0) +
    (id.isRoot ? 2 : 0) +
    (id.privateAddress ? 1 : 0);
  const candidates = identities.filter(
    id => usable(id) && (!needsPrivateAddress || (id.privateAddress && id.singleSig))
  );
  return [...candidates].sort((a, b) => score(b) - score(a))[0] || null;
};

const findIdentity = async address => {
  const identities = await getIdentities();
  return identities.find(id => id.address === address) || null;
};

// Resolves a name ("alice@", "dudecoin") or i-address to an identity on chain.
const resolveIdentity = async nameOrAddress => {
  const chain = await getChain();
  const result = await daemon.call('getidentity', [nameOrAddress]);
  return {
    address: result.identity.identityaddress,
    fullyQualifiedName: result.fullyqualifiedname,
    ...(await describeIdentity({...result, cansignfor: result.cansignfor}, chain)),
  };
};

const resolveCurrency = async nameOrId => {
  const currency = await daemon.call('getcurrency', [nameOrId]);
  return {
    id: currency.currencyid,
    name: currency.fullyqualifiedname || currency.name,
    systemId: currency.systemid,
  };
};

// The tester's own shielded reply address, derived by the daemon from the tester's private seed.
// Nothing is added to the wallet; the extended viewing key decrypts what is sent to it.
const getReplyKeys = async () => {
  if (replyKeys) return replyKeys;
  const result = await daemon.call('z_getencryptionaddress', [{seed: store.seed(), hdindex: 0}]);
  replyKeys = {
    address: result.address,
    extendedViewingKey: result.extendedviewingkey,
    incomingViewingKey: result.ivk || result.incomingviewingkey,
  };
  return replyKeys;
};

module.exports = {
  getChain,
  getIdentities,
  preferredIdentity,
  findIdentity,
  resolveIdentity,
  resolveCurrency,
  getReplyKeys,
  usable,
};
