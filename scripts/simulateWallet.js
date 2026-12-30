// Builds wallet replies the way Verus Desktop's consent window does, for the self-test. It signs
// and encrypts with the daemon; it never broadcasts anything.
const crypto = require('crypto');

const BN = require('bn.js');
const P = require('verus-typescript-primitives');

const daemon = require('../server/daemon');

const compact = (address, chainName) => P.CompactIAddressObject.fromAddress(address, chainName);

const encryptTo = async (user, bytes, zaddress) => {
  const result = await daemon.call('signdata', [
    {address: user, messagehex: bytes.toString('hex'), encrypttoaddress: zaddress},
  ]);
  return P.DataDescriptor.fromJson(result.mmrdescriptor_encrypted.datadescriptors[0]);
};

const appKeys = async (user, userPrivateAddress, scope, detail) => {
  const keys = await daemon.call('z_getencryptionaddress', [
    {
      address: userPrivateAddress,
      fromid: user,
      toid: scope,
      encryptionindex: detail.derivationNumber.toNumber(),
      returnsecret: detail.returnESK(),
    },
  ]);
  const response = P.AppEncryptionResponseDetails.fromJson({
    version: 1,
    incomingviewingkey: keys.ivk,
    extendedviewingkey: keys.extendedviewingkey,
    address: keys.address,
    extendedspendingkey: detail.returnESK() ? keys.extendedspendingkey : undefined,
  });
  if (detail.requestID) {
    response.requestID = detail.requestID;
    response.toggleContainsRequestID();
  }
  return encryptTo(user, response.toBuffer(), detail.encryptResponseToAddress.toAddressString());
};

const dataPacketSignatures = async (user, detail) => {
  const items = [
    ...detail.signableObjects.map(item =>
      typeof item === 'string' ? Buffer.from(item, 'utf8') : Buffer.from(item.toBuffer())
    ),
    ...(detail.statements || []).map(text => Buffer.from(text, 'utf8')),
  ];
  const values = [];
  for (const bytes of items) {
    const result = await daemon.call('signdata', [{address: user, messagehex: bytes.toString('hex')}]);
    values.push({[P.SignatureDataKey.vdxfid]: P.SignatureData.fromJson(result.signaturedata)});
  }
  return new P.DataDescriptor({
    version: P.DataDescriptor.DEFAULT_VERSION,
    objectdata: new P.VdxfUniValue({values}).toBuffer(),
  });
};

// `found` is a list of credential JSON, e.g. what a wallet read from the identity; without it a
// made-up login is returned.
const credentials = (scope, credentialKey, found) =>
  new P.DataDescriptor({
    version: P.DataDescriptor.DEFAULT_VERSION,
    objectdata: new P.VdxfUniValue({
      values: (
        found || [
          {
            version: 1,
            credentialkey: credentialKey,
            credential: ['simulated-user', 'simulated-password'],
            scopes: [scope],
            label: 'Simulated',
          },
        ]
      ).map(json => ({[P.DATA_TYPE_OBJECT_CREDENTIAL.vdxfid]: P.Credential.fromJson(json)})),
    }).toBuffer(),
  });

// Answers a generic request as `user`. Returns the response bytes.
const answerGenericRequest = async ({request, user, userPrivateAddress, chain, walletTxid, foundCredentials}) => {
  const scope = request.appOrDelegatorID
    ? request.appOrDelegatorID.toIAddress()
    : request.signature.identityID.toIAddress();
  const details = [];
  for (const ordinal of request.details) {
    const detail = ordinal.data;
    if (ordinal instanceof P.AuthenticationRequestOrdinalVDXFObject) {
      details.push(
        new P.AuthenticationResponseOrdinalVDXFObject({
          data: new P.AuthenticationResponseDetails({requestID: detail.requestID}),
        })
      );
    } else if (ordinal instanceof P.UserDataRequestOrdinalVDXFObject) {
      const key = Object.keys(detail.searchDataKey[0])[0];
      details.push(
        new P.DataResponseOrdinalVDXFObject({
          data: new P.DataResponseDetails({requestID: detail.requestID, data: credentials(scope, key, foundCredentials)}),
        })
      );
    } else if (ordinal instanceof P.AppEncryptionRequestOrdinalVDXFObject) {
      details.push(
        new P.DataResponseOrdinalVDXFObject({
          data: new P.DataResponseDetails({
            requestID: detail.requestID,
            data: await appKeys(user, userPrivateAddress, scope, detail),
          }),
        })
      );
    } else if (ordinal instanceof P.DataPacketRequestOrdinalVDXFObject) {
      details.push(
        new P.DataResponseOrdinalVDXFObject({
          data: new P.DataResponseDetails({
            requestID: detail.requestID,
            data: await dataPacketSignatures(user, detail),
          }),
        })
      );
    } else if (ordinal instanceof P.IdentityUpdateRequestOrdinalVDXFObject) {
      details.push(
        new P.IdentityUpdateResponseOrdinalVDXFObject({
          data: new P.IdentityUpdateResponseDetails({
            requestID: detail.requestID,
            txid: Buffer.from(walletTxid, 'hex').reverse(),
          }),
        })
      );
    }
  }

  const response = new P.GenericResponse({
    requestID: request.requestID,
    requestHash: request.getRawDataSha256(),
    details,
    createdAt: new BN(Math.floor(Date.now() / 1000)),
    signature: new P.VerifiableSignatureData({
      version: P.VerifiableSignatureData.DEFAULT_VERSION,
      signatureVersion: new BN(2),
      hashType: P.HASH_TYPE_SHA256,
      systemID: compact(chain.systemId, chain.name),
      identityID: compact(user, chain.name),
    }),
  });
  if (request.isTestnet()) response.setIsTestnet();
  response.setFlags();

  if (request.hasEncryptResponseToAddress()) {
    const multi = response.details.length > 1;
    const descriptor = await encryptTo(
      user,
      response.getDetailsBuffer(),
      request.encryptResponseToAddress.toAddressString()
    );
    response.details = [new P.DataDescriptorOrdinalVDXFObject({data: descriptor})];
    response.flags = response.flags.or(P.GenericResponse.FLAG_DETAILS_ARE_ENCRYPTED);
    if (multi) response.flags = response.flags.or(P.GenericResponse.FLAG_MULTI_DETAILS);
    response.setFlags();
  }

  response.setSigned();
  const signed = await daemon.signHash(user, response.getRawDataSha256().toString('hex'));
  response.signature.signatureAsVch = Buffer.from(signed.signature, 'base64');
  return response.toBuffer();
};

const answerLoginRequest = async ({requestJson, user, chain}) => {
  const decision = new P.LoginConsentDecision({
    decision_id: requestJson.challenge.challenge_id,
    request: new P.LoginConsentRequest(requestJson),
    created_at: Math.floor(Date.now() / 1000),
  });
  const signed = await daemon.signHash(user, decision.toSha256().toString('hex'));
  return new P.LoginConsentResponse({
    system_id: chain.systemId,
    signing_id: user,
    decision,
    signature: new P.VerusIDSignature({signature: signed.signature}, P.LOGIN_CONSENT_RESPONSE_SIG_VDXF_KEY),
  });
};

// The provisioning request the consent window posts, signed by an R-address in the wallet.
const provisioningRequest = async ({challengeId, name, parent, systemId, signingAddress}) => {
  const request = new P.LoginConsentProvisioningRequest({
    signing_address: signingAddress,
    challenge: new P.LoginConsentProvisioningChallenge({
      challenge_id: challengeId,
      created_at: Math.floor(Date.now() / 1000),
      name,
      system_id: systemId,
      parent,
    }),
  });
  const signed = await daemon.signHash(signingAddress, request.challenge.toSha256().toString('hex'));
  request.signature = new P.VerusIDSignature({signature: signed.signature}, P.IDENTITY_AUTH_SIG_VDXF_KEY);
  return request;
};

const randomName = () => `tester${crypto.randomBytes(4).toString('hex')}`;

module.exports = {answerGenericRequest, answerLoginRequest, provisioningRequest, randomName};
