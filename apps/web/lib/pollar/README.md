# Pollar Integration (KindFi)

Isolated module for [Pollar](https://docs.pollar.xyz) social/email wallet onboarding bridged into KindFi's NextAuth session.

## Feature flag

Enable Pollar in production at build time and at runtime. The following configuration is for local Testnet development.

```bash
NEXT_PUBLIC_ENABLE_POLLAR_ONBOARDING=true
NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK=testnet
NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY=pub_testnet_...
POLLAR_SECRET_KEY=sec_testnet_...   # server-only
```

## Architecture

```
Pollar login (Google/GitHub/Email)
  → Pollar SDK session (with or without a wallet)
  → POST /api/auth/pollar/callback → POST https://server.api.pollar.xyz/v3/tokens/verify
  → profiles upsert (onboarding_provider=pollar)
  → signIn('pollar') → NextAuth JWT
  → Donations/escrow via signAndSubmitTx(unsignedXdr)
```

KindFi checks the [Pollar Server API](https://server.api.pollar.xyz/openapi.v3.json) response before linking a profile or issuing a session.
If verification fails, sign-in stops. Keep the publishable and secret keys on the same application and network.

Signed-in accounts with a role can open `/profile` even without a bio. Accounts with a pending or missing role go to `/onboarding`.
Protected actions still require full onboarding. Apply `20260820000000_add_onboarding_state_to_profiles.sql` so KindFi can save onboarding progress.

Deploy the role-only login lookup before applying `20261230035936_restrict_anonymous_profile_reads.sql`. Anonymous clients can select public profile fields by ID. Selecting all columns or filtering by email will fail. Keep profile email lookups on the server after verifying the Pollar identity.

## Dashboard setup (required)

1. **Treasury → Tokens & Trustlines**: USDC for your network
2. **Treasury → Funding Mode**: Immediate (dev) or Deferred + KYC activation (prod NGOs)
3. **Treasury → Sponsorship**: Enable Soroban/contract ops for Trustless Work escrow
4. **Treasury → Auth Policy**: Allowlist TW escrow contract IDs + function names in call tree
5. **Application → Allowed redirect URIs**: Add your dev origin (e.g. `http://localhost:3000`) and production URL — required for Google/GitHub OAuth **and** for server-side session verification (`ORIGIN_NOT_ALLOWED` if missing)

## Client wiring checklist

- `KindfiPollarProvider` wraps the app with `@pollar/react/styles.css` imported
- Use `https://sdk.api.pollar.xyz` for the browser SDK and `https://server.api.pollar.xyz` for the server.
- CSP `connect-src` must include `https://sdk.api.pollar.xyz`
- Use `login({ provider: 'google' })` from `usePollar()`, not a raw fetch

## Classic wallet send (profile)

Profile **Send assets** builds unsigned classic payment XDR locally, verifies it pre-sign, then submits via `signAndSubmitTx`.

1. **Treasury → Auth Policy**: Allow classic payment destinations used in QA (or broader payment policy if your org permits)
2. Fund custodial G-address with XLM + USDC trustline on the target network
3. Run `spike/classic-payment-spike.md` on testnet

If Auth Policy rejects classic payments, the UI shows a `pollar_policy` error with setup guidance.

## Trustless Work signing spike

Validate on testnet before mainnet:

1. Create Pollar test user with USDC balance
2. Deploy a TW escrow with Pollar G-address as signer
3. Call `fundEscrow` → pass unsigned XDR to `signAndSubmitTx`
4. Confirm Auth Policy allows the escrow invocation

See `spike/trustless-work-fund-escrow-spike.md` for the testnet validation checklist.

## Sign-in methods

Production uses Pollar for both `/sign-up` and `/sign-in`. Passkey login, registration, and the legacy signup email flow are disabled there. Existing sessions expire normally.

Development, tests, and Vercel previews retain the legacy flow at `/sign-up?flow=passkey` and `/sign-in?flow=passkey`.

## Deferred funding + KYC

When using Pollar Deferred mode, `POST /api/pollar/wallets/activate` is called automatically from the Didit KYC webhook on approval.

## Troubleshooting

### `401` on `POST /v3/auth/refresh`

Usually a **stale or reused refresh token** in browser storage — common in dev when React remounts multiple SDK clients.

1. **One-time fix:** DevTools → Application → clear site data for `localhost:3000` (or run `clearStalePollarStorage()` from the browser console after importing the helper).
2. **Code fix (already applied):** `KindfiPollarProvider` passes a **singleton** `PollarClient` instance (not a config object) so remounts do not create competing refresh loops.
3. Sign in again with Pollar after clearing storage.


The SDK calls this once on load to verify a persisted session. Common causes:

1. **Pollar provider remounting** — keep `KindfiPollarProvider` outside `SessionProvider` so NextAuth key changes do not recreate the SDK client.
2. **Aggressive logout loops** — do not call `client.logout()` while `verified` is still `false`; wait for the SDK to finish resume.
3. **Testnet daily cap** — testnet keys are limited to ~1,000 requests/day; wait for UTC reset or contact Pollar for a bump.
4. **Dashboard domains** — add every origin you use (`http://localhost:3000`, preview URLs, production) under **Build → Domains**. Missing origins cause failed resumes and retries.

### User completes Pollar login but KindFi session is missing

The bridge runs only after Pollar sets `verified: true` (server confirmed session). Ensure:

- `loginWithPollar()` (not raw `openLoginModal()`) was used so auto-bridge is armed.
- Check that `POLLAR_SECRET_KEY` and `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` match the network in `NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK`.
- Pollar account includes an email (required for KindFi profile linking).


- Pollar smart-wallet (C-address) for escrow — Trustless Work requires G-address signing
- `NEXT_PUBLIC_ENABLE_SMART_ACCOUNT_CREATION` remains separate and off in production
