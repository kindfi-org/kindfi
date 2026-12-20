# Donation wallet checkout

The project sidebar defaults to **Connect or use an existing Stellar wallet**,
including for donors signed in with Pollar. Selecting an option does not create
or activate a wallet. The donor must submit a valid donation and pass compliance
and escrow preflight first.

The explicit embedded option uses the pinned Pollar SDK's `createWallet()` only
when there is no existing Stellar wallet. It then calls `refreshWalletState()`.
An already-ready wallet is reused. Immediate funding and an account that is
still being created are allowed to settle without another activation request.
A deferred wallet that is not funded uses `POST /api/pollar/wallets/activate`
with `{ projectId, amount }`. This boundary belongs to #1170 and is mocked by
the regression tests; this change does not implement the server route or change
Pollar dashboard funding settings.

The same verified classic G-address is used for transaction creation, signing,
submission, and contribution recording. Contract C-addresses are rejected.
External wallet addresses are read from Wallets Kit rather than a stale render
or local storage. Non-donation consumers retain the shared signer facade.

The form preserves its input after cancellation, provider failure, or a readiness
timeout. A synchronous guard prevents two clicks from starting two attempts.
Confirmed SDK confirmation rejection or a confirmed failed transaction permits
a retry. Pending/co-signing and unknown transport outcomes stop further donation
attempts on the page: check wallet activity first, and reload to retry only after
confirming that no successful or pending donation exists. Reloading alone does
not establish that a payment failed.

## Regression checks

From `apps/web`, run:

```sh
bun test test/donation-checkout.test.ts test/external-donation-signer.test.ts
```

These tests use mocked provisioning/activation and local test-only signing.
They do not spend funds, validate the live activation service, or establish
production dashboard readiness.

## Testnet checkout verification

Before enabling on-demand wallet creation in production, verify with the #1170
route and a configured Testnet Pollar application:

1. Login, view a project, change wallet selection, and abandon checkout: no
   provisioning or activation calls.
2. Submit invalid amounts or reject compliance preflight: no provisioning calls.
3. Donate through an external G-address while signed in with Pollar: only the
   selected external wallet signs, with no Pollar create/activate calls.
4. Confirm first and repeat embedded donations. Check deferred and immediate
   funding separately; repeat donation reuses the ready wallet.
5. Cancel connection/signing, simulate provider failure and delayed readiness,
   and double-click submit. Input remains available for safe retries, with only
   one active funding/submission attempt.
6. Switch wallet account/network during signing: no stale signed XDR is sent.
   Simulate a pending response and confirm that another donation is blocked.

The independent walletless-login and KYC activation rollout gates in
`lib/pollar/README.md` still apply.
