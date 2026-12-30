// Builds and signs request envelopes (v2 GenericRequest and v1 LoginConsentRequest), and checks
// the result the way the wallets will.
const BN = require('bn.js');
const QRCode = require('qrcode');
const P = require('verus-typescript-primitives');

const daemon = require('./daemon');
const mobileCheck = require('./mobileCheck');
const {errorMessage, nowSeconds, randomIAddress} = require('./util');

const MOBILE_MAX_LINK = 2046;

const compactI = (ctx, address) => P.CompactIAddressObject.fromAddress(address, ctx.chain.name);

const requirePublicUrl = (ctx, purpose) => {
  if (!ctx.publicUrl) {
    throw new Error(
      `${purpose} needs a public HTTPS address that forwards to this app. Add one in Settings first.`
    );
  }
  return ctx.publicUrl;
};

const RESPONSE_MODES = [
  {value: 'redirect', label: 'Redirect the browser to this app'},
  {value: 'post', label: 'POST to the public URL'},
  {value: 'redirect-public', label: 'Redirect to the public URL'},
  {value: 'post-and-redirect', label: 'POST to the public URL, or redirect here'},
  {value: 'none', label: 'Don’t ask for a reply'},
];

const responseUris = (ctx, mode, recordId) => {
  const local = `${ctx.localBase}/callback/${recordId}`;
  switch (mode) {
    case 'none':
      return [];
    case 'redirect':
      return [P.ResponseURI.fromUriString(local, P.ResponseURI.TYPE_REDIRECT)];
    case 'post':
      return [
        P.ResponseURI.fromUriString(
          `${requirePublicUrl(ctx, 'A POST reply')}/webhook/${recordId}`,
          P.ResponseURI.TYPE_POST
        ),
      ];
    case 'redirect-public':
      return [
        P.ResponseURI.fromUriString(
          `${requirePublicUrl(ctx, 'A public redirect')}/callback/${recordId}`,
          P.ResponseURI.TYPE_REDIRECT
        ),
      ];
    case 'post-and-redirect':
      return [
        P.ResponseURI.fromUriString(
          `${requirePublicUrl(ctx, 'A POST reply')}/webhook/${recordId}`,
          P.ResponseURI.TYPE_POST
        ),
        P.ResponseURI.fromUriString(local, P.ResponseURI.TYPE_REDIRECT),
      ];
    default:
      throw new Error(`Unknown reply option "${mode}".`);
  }
};

const newSignatureData = (ctx, signer) =>
  new P.VerifiableSignatureData({
    // Version 1 is VerifiableSignatureData.DEFAULT_VERSION; the constructor otherwise leaves 0,
    // which the library names VERSION_INVALID.
    version: P.VerifiableSignatureData.DEFAULT_VERSION,
    signatureVersion: new BN(2),
    hashType: P.HASH_TYPE_SHA256,
    systemID: compactI(ctx, ctx.chain.systemId),
    identityID: compactI(ctx, signer),
  });

// Signs the envelope's hash (getRawDataSha256, which leaves out the signature) with the daemon.
// Verus Desktop checks it with verifyhash; Verus Mobile's library checks the same signature.
const buildGenericRequest = async (
  ctx,
  {details, signed, signer, responseMode = 'none', encryptReply, appScope, recordId, bare = false}
) => {
  const params = {
    details,
    flags: ctx.chain.testnet ? P.GenericRequest.FLAG_IS_TESTNET : P.GenericRequest.BASE_FLAGS,
  };
  let requestId = null;
  if (!bare) {
    requestId = randomIAddress();
    params.requestID = compactI(ctx, requestId);
    params.createdAt = new BN(nowSeconds());
  }
  const uris = responseUris(ctx, responseMode, recordId);
  if (uris.length > 0) params.responseURIs = uris;
  if (encryptReply) {
    params.encryptResponseToAddress = P.SaplingPaymentAddress.fromAddressString(ctx.reply.address);
  }
  if (appScope) params.appOrDelegatorID = compactI(ctx, appScope);
  if (signed) params.signature = newSignatureData(ctx, signer);

  const request = new P.GenericRequest(params);
  request.setFlags();
  if (signed) {
    request.setSigned();
    const result = await daemon.signHash(signer, request.getRawDataSha256().toString('hex'));
    request.signature.signatureAsVch = Buffer.from(result.signature, 'base64');
  }
  return {request, requestId};
};

const buildLoginConsentRequest = async (ctx, {signer, challenge}) => {
  const request = new P.LoginConsentRequest({
    system_id: ctx.chain.systemId,
    signing_id: signer,
    challenge,
  });
  const result = await daemon.signHash(signer, request.challenge.toSha256().toString('hex'));
  request.signature = new P.VerusIDSignature(
    {signature: result.signature},
    P.IDENTITY_AUTH_SIG_VDXF_KEY
  );
  return request;
};

const qrSvg = async link => {
  try {
    return await QRCode.toString(link, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: link.length > 1200 ? 'L' : 'M',
      color: {dark: '#000000', light: '#ffffff'},
    });
  } catch {
    return null;
  }
};

const check = (status, title, detail = '') => ({status, title, detail});

const linkChecks = async (link, {qr}) => {
  const checks = [];
  if (!qr) {
    checks.push(
      check('info', 'Too large for a QR code', `The link is ${link.length} characters long.`)
    );
  }
  if (link.length >= MOBILE_MAX_LINK) {
    checks.push(
      check(
        'warn',
        `The link is ${link.length.toLocaleString()} characters long`,
        'Verus Mobile refuses deeplinks of 2,046 characters or more. Verus Desktop has no limit.'
      )
    );
  }
  return checks;
};

const mobileChecks = result => {
  if (result == null) return [];
  if (result.error) {
    return [check('fail', 'Verus Mobile’s library could not read the request', result.error)];
  }
  const checks = [
    check(
      result.structure ? 'pass' : 'fail',
      result.structure
        ? 'Structure accepted by Verus Mobile’s library'
        : 'Structure rejected by Verus Mobile’s library',
      'validateUnsignedGenericRequest, the detail order and combination rules both wallets apply.'
    ),
  ];
  if (result.signature != null) {
    checks.push(
      check(
        result.signature ? 'pass' : 'fail',
        result.signature
          ? 'Signature accepted by Verus Mobile’s library'
          : 'Signature rejected by Verus Mobile’s library',
        'Checked with the verusid-ts-client in your Verus Mobile checkout.'
      )
    );
  }
  return checks;
};

const genericRequestChecks = async (ctx, request, link, {qr}) => {
  const checks = [];
  try {
    const decoded = P.GenericRequest.fromWalletDeeplinkUri(link);
    const same = decoded.toBuffer().equals(request.toBuffer());
    checks.push(
      check(
        same ? 'pass' : 'fail',
        same ? 'The link decodes back to this request' : 'The link decodes to different bytes'
      )
    );
  } catch (error) {
    checks.push(check('fail', 'The link does not decode', errorMessage(error)));
  }

  if (request.isSigned()) {
    const signer = request.signature.identityID.toIAddress();
    const verified = await daemon.verifyHash(
      signer,
      request.signature.signatureAsVch.toString('base64'),
      request.getRawDataSha256().toString('hex')
    );
    checks.push(
      check(
        verified ? 'pass' : 'fail',
        verified ? 'Signature verifies on this daemon' : 'Signature does not verify',
        'verifyhash over the request hash, the check Verus Desktop makes.'
      )
    );
  } else {
    checks.push(
      check(
        'info',
        'Unsigned request',
        'Wallets accept unsigned requests only when every detail is an invoice, a gift card or a wallet backup.'
      )
    );
  }

  checks.push(...mobileChecks(await mobileCheck.checkGenericRequest(ctx.chain, request.toBuffer())));
  checks.push(...(await linkChecks(link, {qr})));
  return checks;
};

const loginRequestChecks = async (ctx, request, link, {qr}) => {
  const checks = [];
  try {
    const decoded = P.LoginConsentRequest.fromWalletDeeplinkUri(link);
    const same = decoded.toBuffer().equals(request.toBuffer());
    checks.push(
      check(
        same ? 'pass' : 'fail',
        same ? 'The link decodes back to this request' : 'The link decodes to different bytes'
      )
    );
  } catch (error) {
    checks.push(check('fail', 'The link does not decode', errorMessage(error)));
  }
  const verified = await daemon.verifyHash(
    request.signing_id,
    request.signature.signature,
    request.challenge.toSha256().toString('hex')
  );
  checks.push(
    check(
      verified ? 'pass' : 'fail',
      verified ? 'Signature verifies on this daemon' : 'Signature does not verify',
      'verifyhash over the challenge hash, the check Verus Desktop makes.'
    )
  );
  const mobile = await mobileCheck.checkLoginConsentRequest(ctx.chain, request.toJson());
  if (mobile) {
    checks.push(
      mobile.error
        ? check('fail', 'Verus Mobile’s library could not read the request', mobile.error)
        : check(
            mobile.signature ? 'pass' : 'fail',
            mobile.signature
              ? 'Signature accepted by Verus Mobile’s library'
              : 'Signature rejected by Verus Mobile’s library',
            'verifyLoginConsentRequest in your Verus Mobile checkout.'
          )
    );
  }
  checks.push(...(await linkChecks(link, {qr})));
  return checks;
};

module.exports = {
  RESPONSE_MODES,
  compactI,
  requirePublicUrl,
  responseUris,
  buildGenericRequest,
  buildLoginConsentRequest,
  qrSvg,
  check,
  genericRequestChecks,
  loginRequestChecks,
};
