# Verus Request Tester

A local web app that creates, signs and checks every deeplink and generic request type that Verus Desktop handles, against a local testnet daemon. Pick a request type, change any option or keep the defaults, open the link in Verus Desktop, and the tester verifies the reply when it comes back.

It builds requests with `verus-typescript-primitives` at commit `4e08609`, the version Verus Desktop PR #310 and consent client PR #9 use, so requests serialize exactly as the PRs expect.

## Run it

Requires Node 22.13 or later, pnpm, and a running testnet daemon.

```sh
pnpm install
cp .env.example .env      # then fill in the daemon's RPC user and password
pnpm start
```

Open <http://127.0.0.1:4747>.

## Request types

| Type | What it sends | What comes back |
| --- | --- | --- |
| Login (v1) | A signed `LoginConsentRequest` on the wallet's `x-callback-url` link. It can also offer a new VerusID. | A signed `LoginConsentResponse` by redirect or webhook. |
| Authentication | A signed v2 request with one authentication detail. | A signed response naming the identity the user chose. |
| Identity provisioning | Sign-in plus a provision-identity detail whose webhook is this tester. | The wallet posts a provisioning request to the tester, which can register the ID on chain. |
| Saved credentials | A user-data request for credentials scoped to the requesting app. The reply must be encrypted. | The credentials, encrypted to the tester's reply address. |
| App encryption keys | Sign-in plus an app-encryption detail. | The app's keys, sealed to the tester's reply address and then decrypted here. |
| Data packet signing | Text items, a JSON data descriptor and statements to sign. | One signature per item. The tester verifies each one. |
| Identity update | A change to a wallet identity: a note, a login for this app, or custom identity JSON. | The update's transaction ID. |
| VerusPay invoice | A signed or unsigned invoice, optionally tagged, any-amount or expiring. | No reply. *Check for Payment* looks for payments to the destination and, for a tagged invoice, counts only payments that carry its tag. |
| Gift card | An unsigned spendable key in the format both wallets create, optionally password-protected. | No reply. *Fund Card* and *Balance* show what the card holds. |
| Wallet backup | A create-wallet-backup detail, which Verus Desktop does not implement. | Desktop's refusal. |

Every option has a working default. Each request also has these settings:

- The signing identity.
- Whether to sign, where signing is optional.
- Whether to put a sign-in detail first.
- How the reply is sent.
- Whether the reply is encrypted.
- An app or delegator identity (`appOrDelegatorID`).

## How replies reach the tester

By default, requests ask the wallet to redirect the browser to `http://127.0.0.1:4747/callback/<id>`. Verus Desktop allows loopback redirects, so this works without any setup. The request page updates when the reply arrives.

POST replies and provisioning webhooks need a public HTTPS address, because Verus Desktop only calls public HTTPS hosts. Run a tunnel, then paste its address in Settings:

```sh
cloudflared tunnel --url http://127.0.0.1:4747
```

Only `/callback`, `/webhook` and `/provision` answer on the public address. The UI and its API answer only on `127.0.0.1`.

Replies copied out of a wallet can also be checked: use *Paste a reply* on the request page.

## What the tester checks

Before you open a request, the tester checks it:

- The link decodes back to the same bytes.
- The signature verifies with the daemon's `verifyhash`, the check Verus Desktop makes.
- With `VERUS_MOBILE_PATH` set in `.env`, Verus Mobile's own `verusid-ts-client` checks the request's structure and signature.
- Links of 2,046 characters or more are flagged, because Verus Mobile refuses them.

When a reply arrives, the tester checks:

- The reply is bound to this request: its request hash and request ID match.
- The reply's signature verifies.
- Encrypted details decrypt with the tester's reply key, and each detail answers the request detail with the same ID.
- Detail-specific results: each credential, the app keys, every data-packet signature, and the identity update's transaction. That transaction must be on this daemon, mempool included, and must be the one that now defines the identity.

It also flags where a reply differs from what Verus Mobile sends:

- signature data version 0;
- no `handledBy`;
- the app scope not repeated in the reply.

## What spends testnet funds

Only these actions broadcast transactions. Each uses the daemon's wallet.

- **Fund Card** sends the amount you enter to the gift card. It asks first.
- **Provisioning in "register" mode** sends a name commitment and then the registration. Sub-IDs of `dudecoin` (the default) have no registration fee on testnet; a root VerusID costs 100 VRSCTEST. Each provisioning request registers at most one identity, even when copies of it arrive at once, and only under the parent and chain the request offered. If the wallet's coins are tied up in unconfirmed transactions, the service replies "pending" and tries again every 30 seconds for up to 10 minutes.
- **Identity updates** cost the network fee when you approve them in the wallet.

Creating, signing and checking requests broadcasts nothing.

## Self-test

```sh
pnpm check
```

The self-test starts a second server on port 4798 with a temporary data folder, then:

1. Creates every request type.
2. Answers each request the way Verus Desktop's consent window does, by redirect, webhook and the provisioning webhook.
3. Confirms each reply is verified, decrypted and matched.
4. Confirms the tester flags a tampered signature, a reply to another request, missing encryption and signature version 0.
5. Checks gift card key derivation against a vector computed with Verus Desktop's own code.

It signs and encrypts with the daemon but broadcasts nothing.

## Files

- `server/` — HTTP server, request types (`server/types/`), reply checks, provisioning service, gift cards and invoices.
- `public/` — the web interface (plain HTML, CSS and JavaScript, no build step).
- `scripts/` — the self-test and the simulated wallet it uses.
- `data/state.json` — created on first run. It holds:
  - the tester's private seed, which derives its reply address;
  - your requests and the replies received;
  - gift card recovery words and passwords.

  It is readable by you only and ignored by git, like `.env`.
