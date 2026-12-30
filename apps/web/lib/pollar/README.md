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

1. **Wallets → Tokens**: enable USDC for the selected network.
2. **Wallets → Settings → Wallet creation**: keep the current mode until the [On demand rollout gates](#deployment-gates-keep-on-demand-disabled-until-these-pass) pass.
3. **Wallets → Starting balance → Stellar**: inspect Immediate/Deferred funding and starting XLM independently of wallet creation.
4. **Wallets → Sponsored fees / Signing rules**: review sponsorship and allowlist Trustless Work contract IDs and functions.
5. **Developers → Websites**: allow the origins and redirect URIs for this application/environment.

These labels follow the [current operator guide](https://docs.pollar.xyz/docs/operator-guide/dashboard-overview). Test mode and Live are separate applications with separate keys and settings.

## Client wiring checklist

- `KindfiPollarProvider` wraps the app with `@pollar/react/styles.css` imported
- Use `https://sdk.api.pollar.xyz` for the browser SDK and `https://server.api.pollar.xyz` for the server.
- CSP `connect-src` must include `https://sdk.api.pollar.xyz`
- Use `login({ provider: 'google' })` from `usePollar()`, not a raw fetch

## Classic wallet send (profile)

Profile **Send assets** builds unsigned classic payment XDR locally, verifies it pre-sign, then submits via `signAndSubmitTx`.

1. **Wallets → Transaction rules**: Allow classic payment destinations used in QA (or broader payment policy if your org permits)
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

Current KindFi code calls `activatePollarWalletForProfile` from KYC approval and retry paths. That legacy behavior must be gated before the donation-triggered rollout below; Deferred funding alone does not prevent a KYC-triggered charge.

## Prepare an On demand rollout on Testnet

Use this runbook to validate that only an intentional embedded-wallet donation triggers wallet creation and paid activation. This is preparation for the checkout/auth code changes, not authorization to change Live configuration. Record source checks and actual Testnet observations separately.

### Select the application and environment

In the Pollar dashboard, select the KindFi application and choose **Test mode** in the top-bar environment toggle, then open **Wallets → Settings → Wallet creation → On demand**. The toggle switches between separate Test mode and Live counterpart apps; Test mode maps to Stellar Testnet. This controls the selected application's wallet creation; it is not KindFi's feature flag or Stellar funding mode. Before saving, confirm the displayed application/environment and matching Testnet publishable and secret keys. Do not switch Live or reuse Live keys.

Separately, **Wallets → Starting balance → Stellar** controls **Immediate** versus **Deferred** funding. On demand determines when a wallet is provisioned; Deferred determines when its Stellar account is funded. Neither setting replaces the other. Existing wallets remain, and changing creation mode does not reverse their activation or reserve sponsorship.

Use the same Testnet application for `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` and server-only `POLLAR_SECRET_KEY`. Deploy with `NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK=testnet` and Testnet escrow/contracts. `lib/pollar/config.ts` selects mainnet only when that variable is `mainnet`; do not rely on a default during rollout. Save the previous creation mode, funding mode, custody mode, enabled chains/assets, starting balances, application ID and deployment commit before any Testnet change.

### Deployment gates: keep On demand disabled until these pass

The locked `@pollar/core` and `@pollar/react` versions are **0.12.0** in `bun.lock`. Their installed declarations expose `hasWallet()` / `createWallet()` and React's `hasWallet` / `createWallet`. Official docs require **0.11.4 or later** for walletless sessions. SDK support alone does not make KindFi ready:

- **Walletless authentication:** signup, login, refresh and the NextAuth bridge must accept an authenticated session with `wallet.address = null`, `wallet.provisioning = 'NONE'` and an empty `wallets` list. Do not fabricate an address, force wallet creation, or sign the visitor out. The auth bridge accepts this state; still validate it against the deployed Pollar SDK and server verification API before enabling On demand.
- **Explicit embedded checkout:** create a wallet only after the visitor chooses the embedded-wallet path and confirms the donation intent. Re-read the updated session/address before signing. Handle provisioning, wallet-required errors, cancellation and retry without duplicate creation or donation submission. Opening a modal, entering an amount or abandoning checkout must not provision anything.
- **Funding at the intended boundary:** if Deferred is selected, fund only after the approved donation intent and required compliance checks. Wait for confirmed activation before submitting escrow funding. Handle already-funded responses and pending co-sign approval idempotently. Current KYC approval and retry paths can invoke `activatePollarWalletForProfile`; deploy a gate for these paths before rollout. KYC approval alone must not sponsor a new account.
- **Supported server funding:** current `activatePollarWallet` calls the legacy `/v1/wallets/activate` and treats a missing endpoint as a best-effort no-op. The current official server API documents `POST https://server.api.pollar.xyz/v3/wallets/fund`. A code PR must reconcile that integration; a successful KindFi activation timestamp is not proof of funding. Handle `202` approval-pending, confirmed success and `WALLET_ALREADY_FUNDED` distinctly.
- **External-wallet separation:** a connected Stellar wallet must keep its existing signer and must not call embedded provisioning or sponsor a duplicate account. Test this with an already-funded external G-address. The current SDK's external-wallet provisioning behavior differs from newer multichain SDKs; the current docs require 0.12.1+ for cross-chain Turnkey provisioning. Keep this run Stellar-only and record custody settings.

After those capabilities are deployed and tested, an operator may enable On demand for the isolated Testnet application. A contributor can prepare the test accounts, evidence template and review without dashboard access or these code PRs being merged.

### Pass/fail matrix

Use new Testnet identities with no existing embedded wallet for the first five rows. Run first and repeat embedded donations with the same separate identity. Counts are **increments per scenario**, not lifetime totals or endpoint call counts. A creation is one new embedded Stellar wallet record; a paid activation is one successful on-chain sponsored account creation/reserve commitment (or its matching credits debit), not each fee or trustline operation. Restrict the application to Stellar for this matrix.

| Scenario | Expected new embedded wallets | Expected paid activations | Pass condition |
| --- | ---: | ---: | --- |
| Signup, no checkout | 0 | 0 | KindFi session/profile exists without a wallet; refresh remains signed in |
| Login and session resume, walletless identity | 0 | 0 | Authentication succeeds without provisioning or funding |
| KYC approval, including webhook replay/retry job | 0 | 0 | KYC persists; no creation, funding request or sponsor debit |
| Open donation, select amount, then abandon before confirmation | 0 | 0 | Cancel/reopen and reload do not create or fund a wallet |
| Confirm donation using an already-funded external Stellar wallet | 0 | 0 | Donation uses the external signer; no embedded account is provisioned |
| First confirmed embedded donation | 1 | 1 | One wallet, one successful activation, then one confirmed donation; repeated clicks/retries do not duplicate either |
| Repeat donation with the activated embedded wallet | 0 | 0 | Same wallet/account is reused; only normal transaction fees may recur |

For an existing embedded wallet, login must add zero wallet records. Do not use an unfunded legacy wallet as the walletless-login fixture: official docs say existing-wallet login can maintain funding/trustlines. Test and record that cohort separately before rollout. Likewise, record post-confirmation cancellation separately: creation/activation may already have occurred and cannot be undone by dismissing checkout.

Both Immediate and Deferred can meet the first-donation row only if provisioning itself is delayed to confirmed intent. Immediate funds during provisioning; Deferred requires the gated server funding step. A pending user approval is **pending**, not a paid activation or a pass. A failed donation after successful activation still incurred that activation.

### Verify records and sponsor cost

Before each scenario, capture a UTC timestamp and cursors for the app's wallet/activity records, Testnet transaction history and sponsor/billing records. Use one fixture at a time and wait for outstanding provisioning, approval and webhook retries to settle. Compare the same records afterwards:

1. Confirm the application, Testnet network and fixture identity. Count newly provisioned embedded wallets and correlate provisioning/funding request IDs, status and timestamps. A `createWallet()` retry returning the same address is not a second creation. Do not count an imported external wallet as a new embedded wallet.
2. Inspect the wallet on [Testnet Horizon](https://horizon-testnet.stellar.org). An account lookup returning 404 before activation and 200 afterwards corroborates on-chain creation; a timeout or network error does not prove absence. Check the transaction's successful status and operations, including `create_account`, sponsorship and trustlines. Record the fee payer and actual reserve sponsor, including fee-bump transactions. An address string alone does not prove the account exists.
3. Reconcile the sponsor account and Pollar billing/activity record. Sponsorship locks reserve in the sponsor account; it need not reduce the wallet's displayed balance or transfer reserve XLM to the wallet. Current official funding docs specify a 1 XLM account reserve plus 0.5 XLM per configured trustline. Record actual ledger values, configured starting-balance transfers, transaction fees and any credit debit separately. Do not infer sponsor spend from `pollar_wallet_activated_at` or a nominal API success alone.
4. Match the donation transaction to KindFi's contribution/escrow record. Creation and activation must precede that transaction but follow confirmed embedded intent. Verify the repeat donation reuses the original account.

Use read-only Testnet requests with a local fixture address, for example:

```bash
curl --fail-with-body \
  "https://horizon-testnet.stellar.org/accounts/$TESTNET_WALLET"
curl --fail-with-body \
  "https://horizon-testnet.stellar.org/transactions/$TESTNET_TX/operations"
```

Keep full correlation IDs and public addresses in restricted QA evidence. For a public PR, replace identities, addresses and hashes with consistent aliases; redact email, KYC data, keys, cookies, tokens and authorization headers from screenshots/HAR files. Do not publish signed transaction payloads. Leave timestamps, network, event order, statuses, counts and cost deltas readable.

A usable redacted record looks like this **template, not an executed test**:

```text
Run / deployment / application / environment: <ids> / Testnet
Scenario / fixture / UTC start-end: <scenario> / user-A / <times>
Intent confirmed at: <timestamp or none>
Wallet records before-after / delta: <n> -> <n> / <delta>
Provision / fund request aliases and statuses: <ids> / <statuses>
Account before-after / successful activation tx alias: <404/200> / tx-A
Reserve sponsor / locked-reserve delta / starting balance / fees: <values>
Credits debit / donation tx and contribution aliases: <values or N/A>
Expected creation, activation / observed / verdict: <counts> / <counts> / <status>
```

Any new wallet or sponsored reserve/credit debit before confirmed embedded intent fails the zero-count rows. For a first donation, more than one creation or paid activation fails. A hidden client retry, KYC webhook or activation sweep is still premature spend. Ordinary fees on repeat donations are not additional activations, but must remain visible in the evidence.

### Stop and roll back

If a gate or matrix row fails, stop the Testnet run and pause the new provisioning/funding path and KYC activation retries. Save redacted evidence and identify the last confirmed wallet/funding request before retrying anything.

In the same Testnet application, restore the recorded **Wallets → Settings → Wallet creation** value. Restore funding/starting-balance settings only if this run changed them, and redeploy the previously compatible checkout/auth version if needed. Restoring **At login** can resume signup-time creation/spend: keep the affected Testnet onboarding path paused while verifying rollback. **Never** refuses provisioning and is not an automatic safe replacement for a compatible rollback.

Recheck login/resume and existing-wallet checkout against the recorded baseline. Rollback does not delete wallets, recover already-paid fees, or release sponsored reserves automatically. Reconcile those records separately. Do not change production settings as part of this documentation PR.

### Observations versus pending runs

| Evidence | Status |
| --- | --- |
| `bun.lock` and installed core/react declarations: 0.12.0, walletless-session/provisioning APIs present | Verified by source/package inspection |
| Auth bridge requires an address; KYC/retry activation and legacy server funding call still exist | Verified in current `develop`; rollout gates remain open |
| Official wallet creation/funding docs and SDK changelog checked | Verified against sources below; recheck on rollout day |
| Dashboard application/environment, configured modes, sponsor or credits balance | Pending operator access; no settings changed |
| All seven Testnet matrix rows and actual creation/paid-activation counts | Pending deployment gates and an operator-run Testnet session; no spend observations claimed |

Replace pending rows only with actual dated records, deployment SHA and a redacted evidence link. Source review and mocked tests cannot establish sponsor spend.

Sources (checked 2026-12-19): [dashboard environments](https://docs.pollar.xyz/docs/operator-guide/dashboard-overview#test-mode-vs-live), [wallet settings](https://docs.pollar.xyz/docs/operator-guide/wallets/settings), [wallet creation](https://docs.pollar.xyz/docs/core-concepts/wallet-creation), [funding modes](https://docs.pollar.xyz/docs/core-concepts/funding-modes), [official SDK changelog](https://github.com/pollar-xyz/pollar/blob/main/CHANGELOG.md), and [core SDK](https://github.com/pollar-xyz/pollar/tree/main/packages/core). The live docs describe newer SDK behavior too; check the deployed lockfile rather than assuming every documented feature exists in 0.12.0.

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
4. **Dashboard domains** — add every origin you use (`http://localhost:3000`, preview URLs, production) under **Developers → Websites**. Missing origins cause failed resumes and retries.

### User completes Pollar login but KindFi session is missing

The bridge runs only after Pollar sets `verified: true` (server confirmed session). Ensure:

- `loginWithPollar()` (not raw `openLoginModal()`) was used so auto-bridge is armed.
- Check that `POLLAR_SECRET_KEY` and `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` match the network in `NEXT_PUBLIC_TRUSTLESS_WORK_NETWORK`.
- Pollar account includes an email (required for KindFi profile linking).


- Pollar smart-wallet (C-address) for escrow — Trustless Work requires G-address signing
- `NEXT_PUBLIC_ENABLE_SMART_ACCOUNT_CREATION` remains separate and off in production
