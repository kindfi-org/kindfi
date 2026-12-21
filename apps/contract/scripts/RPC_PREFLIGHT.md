# Stellar RPC Protocol Preflight (`rpc-preflight.mjs`)

Standalone, read-only preflight script that verifies a target Stellar RPC endpoint's **network identity** and **active protocol version** before contract deployment or interaction.

- Queries the official Stellar RPC [`getNetwork`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/get-network) JSON-RPC 2.0 method.
- Requires **no signer**, **no funded account**, and **never builds or submits a transaction**.
- Zero external dependencies (runs with Node.js >= 20 or Bun).

## Compatibility Rule

A target RPC endpoint is **compatible** if and only if both conditions hold:

1. **Network identity matches exactly:**
   `observedPassphrase === expectedPassphrase`
2. **Target protocol meets or exceeds the artifact requirement:**
   `observedProtocol >= requiredProtocol`

Why `>=`? In Stellar/Soroban, protocol upgrades preserve backwards compatibility for existing contract artifacts, whereas an artifact compiled for a newer protocol version may depend on host functions or ledger behavior unavailable on an older network protocol. The active protocol version and network passphrase are reported by the RPC node via the official [`getNetwork`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/get-network) method (see [Stellar RPC Methods](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods)).

## Usage

```bash
node apps/contract/scripts/rpc-preflight.mjs \
  --rpc-url <url> \
  --network-passphrase <passphrase> \
  --required-protocol <integer> \
  [--timeout-ms <ms>] \
  [--json]
```

### Options

| Flag | Required | Description |
| --- | --- | --- |
| `--rpc-url` | Yes* | Target Stellar RPC URL (*falls back to `STELLAR_RPC_URL` or `RPC_URL`) |
| `--network-passphrase` | Yes* | Expected Stellar network passphrase (*falls back to `STELLAR_NETWORK_PASSPHRASE` or `NETWORK_PASSPHRASE`) |
| `--required-protocol` | Yes | Minimum Stellar protocol version required by the contract artifact (non-negative integer) |
| `--timeout-ms` | No | HTTP request timeout in milliseconds (default: `10000`) |
| `--json` | No | Output machine-readable JSON |
| `-h`, `--help` | No | Print usage and exit `0` |

### Exit Codes

- `0` — Compatible target (`observedPassphrase === expectedPassphrase` and `observedProtocol >= requiredProtocol`)
- `1` — Incompatible target, RPC error, or unreachable endpoint
- `2` — Invalid CLI arguments

## Testnet Invocation (Read-Only, No Signer)

Run against the public Stellar Testnet RPC without any keypair or transaction submission:

```bash
node apps/contract/scripts/rpc-preflight.mjs \
  --rpc-url https://soroban-testnet.stellar.org \
  --network-passphrase "Test SDF Network ; September 2015" \
  --required-protocol 22
```

## Fixture Tests

Run the local fixture test suite (covers compatible target, target too old, mismatched network, unreachable endpoint, and JSON-RPC error handling):

```bash
node --test apps/contract/scripts/rpc-preflight.test.mjs
```
