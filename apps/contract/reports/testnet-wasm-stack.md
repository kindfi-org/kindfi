# Testnet WASM stack report

On **2026-12-22 at 13:14 UTC**, Stellar Testnet RPC returned **26 archived
instances across all nine workspace packages**, one missing address, and
**zero confirmed live instances** among the addresses checked. The archived
instances yielded **11 distinct WASM hashes**. Those bytes provide a historical
baseline for prioritizing stack experiments.

The snapshot used SDF's Testnet RPC at ledger **6,384,323**, protocol **30**.
`getNetwork` returned
`Test SDF Network ; September 2015`. For each address, the instance entry
identified the executable hash and the corresponding code entry supplied the
WASM bytes. Both entries must be present with `liveUntilLedgerSeq` at least
equal to the observation ledger to count as live. Every returned instance and
code entry had `liveUntilLedgerSeq: 0`, which the RPC reports for entries
that are no longer live. An omitted entry has unknown history.
[Testnet RPC](https://soroban-testnet.stellar.org),
[Stellar RPC ledger entry documentation](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries)

## Package inventory

The nine package names follow the member manifests on `develop` at
`72129de6a5f6d4f1a4ca4526ccd524859705f134`. The January deployment records
supplied the three auth addresses, and the recorder script supplied quest,
streak, and referral. The NFT, reputation, and governance deployment scripts
print addresses when run. Their Testnet IDs were recovered from the documented
deployer and matched to the WASM exports `mint_with_metadata`,
`set_nft_contract`, and `cast_vote`, respectively.
[Cargo workspace](../Cargo.toml),
[auth deployment record](../auth-deployment-info-testnet.txt),
[deployment update](../DEPLOYMENT_UPDATE.md),
[recorder script](../scripts/grant-recorder-role.sh),
[Testnet operation history](https://horizon-testnet.stellar.org/accounts/GAC63U4ZEGRCIDFMUJM34EVIGOW4PSMJ6B66ELCWSF6ZVYSONKL6LIEA/operations?limit=200&order=desc)

| Cargo package | Deployment script | Documented or recovered Testnet instance | Observed state | Transaction |
| --- | --- | --- | --- | --- |
| `auth_controller` | [deploy-auth.sh](../scripts/deploy-auth.sh) | `CAXLM3X6QF6YUZWUVNV3CFE4SMDTEJEWH3KN7ZTGO4WMYIFOLJJV66FE` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/a79baac15b78cb2cfe86430ed0043348022b025686906c35505b6cedda599329) |
| `account_contract` | [deploy-auth.sh](../scripts/deploy-auth.sh) | `CBD4PVOPBSNKQ4LLNYLVKCY3PW6UXNDZ5GAQDXZDNFGVEKXPO3OVZLYA` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/bc0b4ee7a997e3e44a51f3c192b83ff16edd2cdcec13d8ffaf7b0132af43f44e) |
| `account_factory` | [deploy-auth.sh](../scripts/deploy-auth.sh) | `CDEA3HFVIMUJ3MZPUST4CRZ5SVV3FMPB6PILU6MGSDQZKDLTVTQHRM4D` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/731e316f6440aed4bc0a50335e177845b90f0171a8117a0e1c16327383424f7f) |
| `nft-kindfi` | [deploy-nft.sh](../scripts/deploy-nft.sh) | `CD3KR675GDN3MLCDEVOL7XXBZ7J7TO5DJZQX77O5T4RNU2BAA2AND5KF` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/d82d28b9710aa9146f6f5e950212410b9484e35d8f299017c2f8b01d3e2bfca3) |
| `reputation` | [deploy-reputation.sh](../scripts/deploy-reputation.sh) | `CAAD4MVC3ZEZZYWGJV263HIV7RMNDIBOBGEZZ546FQR4ZD7FOX6GLK3R` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/a0133c8de1e4090300d745df2e542047c35f05e9d2591d35d717888a94f4083c) |
| `quest` | [deploy-quest.sh](../scripts/deploy-quest.sh) | `CAAWF56GKMGXWSGY7MPK6AQ3U2SF5CJLKC3P7UFZCGD2GDJQZ6INEWQK` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/9a674ef8a5a2eaa54eb44494d75d732c2da1810c11c9c3c50bf8da4d2f0228a7) |
| `streak` | [deploy-streak.sh](../scripts/deploy-streak.sh) | `CAGM7PLW6HGNYDRFQ56HCAVGDKJ4M4GNDO5PON3THVPYNMHDP3U6HRCO` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/bcfe9d0883be1fd00cc17e7b327a409b8fe8582280b2751b8d85fbaac077782c) |
| `referral` | [deploy-referral.sh](../scripts/deploy-referral.sh) | `CAU2WK677MCZ4UJ74PDEJEPJCUVKYLBMUV3BS3GHBBDH5P6XZKJLAGWN` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/6273fdb0cf5e98d635d0b330e5e5d0534ae7f304975a79c2a2f2cdc4c877d005) |
| `governance` | [deploy-governance.sh](../scripts/deploy-governance.sh) | `CBSENAADEYPPLB3VZE2SINX4KHMO47URTJ2P5VB6YE56PWG3AVUPZ66S` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/66eb28cb3224cfeec591413cf12598e10d97ffcaae2bec04771e2f734c9bd08d) |

### Additional instances and unverified addresses

| Package | Testnet instance | Observed state | Transaction |
| --- | --- | --- | --- |
| referral (alternate) | `CAESO2THZIWTCQMLMAGGHPFRU6WVY2JSSREKXGBDRSRW5OL7LT6EDKFA` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/a9e3e006b79c35e7f6ce37e97953a3fc6f374ca75889a43b42d7595d30f28b06) |
| reputation (alternate) | `CCSZX5HHWVK6EWGLAOFUCTBIOOOW64RCUD3BEGNC3QHM3INXOWBFZZ3K` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/3c73c84350b2fbf081bd372a74bc89b906d2656282ea0fcc8472118918550674) |
| reputation (alternate) | `CDGDKO2SSQ7ICZRAEGYVACZ4MI4UXSWRUGDJI3R7U3BMLQICX7WVZJMC` | Archived | [Create](https://horizon-testnet.stellar.org/transactions/dd2def18ea1b2845e445c7e47e62fe940d695195b599077647004b1eaac7bc6d) |

The 14 factory-created account instances below were derived from successful
`deploy` calls in the same deployer history. All were archived and used the
same `ec1ff19a693aa031f1b554eeebcb5a2658dfee3bc21bb61f42a1f066e7427dfb`
artifact as the recorded `account_contract` instance. Both alternate
reputation instances share the `a969851cb66205d7ab4ef4c99509f58e83b243af364f6205163100e960324ba7`
artifact.

```text
CA5IUXEO4AGRGPT3PPX2WWQPIIN2QDHV3X5XXTNDHXMQCDP22T3RN7EM
CA3DN4ZZTCKMCRWLDCRSUFBKREO3OJCFI7X4GOQRHI53SMDNML47CLY4
CBSYIERPYSNEFNTJJUMZR7FHNPTWCPXBIPG754XEK3XV5JOAEIQKC4RT
CCIWRPADS3YQEZOLQP7F75G7VMVIQIVSGBSO3QWD4CQKRLAJRFFICXB3
CASBJVPD747WENSCWYPQEC7HS2INIPIKKKZACUO7EVJERJS2G2XMBIOC
CC3DOXD42LNTQ6YGDNU5QLZNBZ5ILBVNTEGJHWBCBZ2NT56ZQYQ7OY7Y
CDAIKYPNJGX7BUPWSJ3V52UDTNED5Y6CHPTK3OMWUJGLXSBUELFFLYK7
CD3YJN6HZIFVCEQDYVRB4ZVX4DSGIACUQHO5SQ2VKYW4FWC2RNWBUB55
CB3KHB4UTOADMHQPAWUMX526SSOEUETOP3K5VXJAJ2HZWZJFGA4QDNBA
CDD426CI6LA5NSCNLZK3JIEHXYFSPWTV6SLKXOFPWM2SVEBWDY2FDFRM
CCMH2WSNWTUZM2FOXJR22VRBFK2T3PFL2GSBU5FEBZ7P6NVAZ3TPY2AB
CCW3NPIK5DJU2HE3U3AXLFF2HZ3OFOOB7PFNAACDYYLOA4ZWG42QUHUD
CDDO4BIA5LW4GRV3QJZIOARYHMPGX672IWPDDLUOQQGJQT5MAQFUZ56U
CDM5LQNZL2DVCCMEBBEUWXF3LNVGZXGPAPZWOKHTXPVEEBTXDURJN5ZI
```

- The [web environment example](../../web/.env.local.example) uses
  `CCZWIOWKT4WGJQHWZFF7ARCQJFVWRXPOKG4WGY6DOZ72OHZEMKXAEGRO` for both controller
  and factory. Testnet RPC omitted the instance entry, so its package
  attribution, TTL, and WASM hash are unverified.
- The older [controller deployment record](../contracts/auth-contracts/auth-controller/deployment-info.txt)
  leaves its contract ID and hash blank. Other deployments outside the
  checked repository references and documented deployer's history are unverified.
- The platform contract addresses in the Mainnet environment template belong
  to the Mainnet configuration. [Mainnet environment template](../mainnet-env-template.txt)

## Archived Testnet WASM measurements

All rows use Stellar Expert's [WASM Stack Estimator](https://stellar.expert/blog/wasm-stack-estimator)
CLI v1.0.0 at [e8999383bd389d0653cc05d87b27060f1046698f](https://github.com/orbitlens/wasm-stack-estimator/tree/e8999383bd389d0653cc05d87b27060f1046698f)
with Node.js `v27.0.0-alpha.0.1.1` and automatic stack-pointer detection.
The observation date, network, and contract IDs appear above. The fetch
verified SHA-256 against the executable hash on each instance and the
estimator ran once per distinct hash.

| Artifact | WASM SHA-256 | Reserved (B) | Initial memory (pages) | Estimated peak (B) and entry | Headroom |
| --- | --- | ---: | ---: | --- | ---: |
| `auth_controller` | `d887023f89062ef5d3585b3ac78f41ad704098b201f1da763371dc7c3929ab29` | 131,072 | 3 | Unbounded via `__check_auth` | — |
| `account_contract` | `ec1ff19a693aa031f1b554eeebcb5a2658dfee3bc21bb61f42a1f066e7427dfb` | 131,072 | 3 | 112 via `__check_auth` | 1,170.29× |
| `account_factory` | `22785ec38f9d1a7843c00bd650429f1b4d0b1f8a0a221dcadf42dad330bd60d1` | 131,072 | 3 | 48 via `deploy` | 2,730.67× |
| `nft-kindfi` | `a1d2b309eba1e2a0ea11cd0f5a741a72b904c7ce371fe6db072b3842bc1725ee` | 1,048,576 | 17 | 336 via `token_uri` | 3,120.76× |
| `reputation` | `34a5a8e922390f80422308e6a87ddc50a700b9e0ab48649404cc2de7c73e588a` | 1,048,576 | 17 | 256 via `renounce_role` | 4,096.00× |
| `quest` | `0aa691282c4f758151e05d33d290f5440c8e4e6388f54b6080b95aa8341eb5f1` | 1,048,576 | 17 | 288 via `renounce_role` | 3,640.89× |
| `streak` | `8f0baa5cc717a0ecd572e4591c90a0ce1643199809d3634325f973309f0bcd6d` | 1,048,576 | 17 | 288 via `renounce_role` | 3,640.89× |
| `referral` | `7218ddd45873186b03e883e20b7a9d54788c83dfa92ce620c53d5572fe9d5a81` | 1,048,576 | 17 | 256 via `renounce_role` | 4,096.00× |
| `governance` | `d04caa8be37c42e837b329a45b43a137e3e84b58bbb3bfddf04a1a5346ecd4ab` | 1,048,576 | 17 | 432 via `cast_vote` | 2,427.26× |
| `referral (alternate)` | `ba054a433e9a42f728d97cd2a31d4865c9ce28aec321eee78b05daf4487cd4d8` | 1,048,576 | 17 | 256 via `renounce_role` | 4,096.00× |
| `reputation (alternate)` | `a969851cb66205d7ab4ef4c99509f58e83b243af364f6205163100e960324ba7` | 1,048,576 | 17 | Unbounded via `record_event` | — |

B denotes bytes. A WASM page is 65,536 B (64 KiB). All artifacts had a
stack-first layout. Reserved stack measures the linear-memory region
inferred from the initial stack pointer and data layout. Headroom is reserved
bytes divided by the estimator's finite peak. The CLI flagged recursion in
the controller's `__check_auth` and the alternate reputation artifact's
`record_event` paths. The other nine hashes produced finite estimates and
zero estimator warnings.

The estimator adds inferred frame sizes along the deepest modeled call
path. Its scope is each artifact's linear-memory stack. Soroban host calls
and other contracts use their own resources. Static paths may include calls
that cannot occur together, and unusual stack-pointer adjustments can escape
detection. A finite result provides a baseline for WASM execution tests with
large inputs and deep call paths. Initial page counts quantify allocated
linear memory. CPU, fees, and safe minimum stack sizes require separate
measurements.
[Estimator methodology and limitations](https://github.com/orbitlens/wasm-stack-estimator/blob/e8999383bd389d0653cc05d87b27060f1046698f/README.md#limitations)

## Local governance benchmark

The repository's existing [governance benchmark](../contracts/governance/bench/README.md)
used Stellar CLI 30.1.0 and Rust 1.100.1 at source revision
`300fe997aa26a3758d1ccee0c671800c604ee12c`. Its local estimator reported
448 B via `cast_vote` for both builds. The candidate passed the benchmark's
create, vote, and close flows with a reduction from 17 initial memory pages
to 1. The two local hashes differ from the archived governance hash, for
which Stellar Expert estimated 432 B.
[Build metadata](../contracts/governance/bench/results/build.json),
[local stack output](../contracts/governance/bench/results/stack-estimate.json),
[WASM probe](../contracts/governance/bench/results/probe.json)

| Local build | WASM SHA-256 | Reserved (B) | Initial memory (pages) | Local estimate (B) |
| --- | --- | ---: | ---: | ---: |
| Baseline | `dcb52180d1cb9b3ab0b12ea4b12456571dd663113d4d3100adc511fabd460bf6` | 1,048,576 | 17 | 448 |
| Candidate | `ce512f742fb9ff0fd876db1b1b41107b2e7fd3c5ce5a84dad5750d0f4249d4de` | 32,768 | 1 | 448 |

## Candidate improvements

This ranking applies to experiments on future builds. The checked addresses
provide no live baseline.

1. **Governance.** Start with the benchmark's 32 KiB candidate. Archived
   headroom is 2,427.26× on a 17-page artifact. The local benchmark exercised
   real WASM and observed a 16-page reduction (1,048,576 B), giving governance
   the highest confidence for a follow-up comparison.
2. **Reputation (finite hash) and referral, then quest and streak, then NFT.**
   All start at 17 pages and their measured headroom ranks these groups at
   4,096.00×, 3,640.89×, and 3,120.76×, respectively. A one-page build would
   save 1,048,576 B of initial memory per VM instantiation. Try a smaller reservation
   with a margin over each peak, then verify the page count and exercise the
   artifact's deepest exports. Confidence is moderate because these figures
   come from static analysis of archived bytes.
3. **Account factory, then account.** The archived builds start at 3 pages,
   with 2,730.67× and 1,170.29× headroom, respectively. A one-page build would
   save 131,072 B of initial memory per VM instantiation. Confidence is moderate for
   an experiment. Exercise the factory's deployment flow and the account's
   deepest authorization path using the compiled WASM.
4. **Auth controller and alternate reputation hash.** Resolve the estimator's
   recursion warnings or measure stack usage during WASM execution before
   choosing a smaller reservation. The artifacts reserve 131,072 B and
   1,048,576 B, respectively. Confidence in a smaller reservation is low
   because neither result gives finite headroom.

## Reproduce the fetch and analysis

The recorded addresses are in this report. To rediscover the history-based
addresses, use the deployer operation history linked above and fetch each
successful creation transaction's `envelope_xdr`. Decode the
`CreateContract` or `CreateContractV2` host function with the Stellar SDK.
The Testnet contract ID encodes the SHA-256 of the XDR
`HashIdPreimage.envelopeTypeContractId`, using the Testnet network ID and
the operation's contract ID preimage. For the factory's `deploy` calls,
use the factory address and the first argument as the salt, as in
[the factory](../contracts/auth-contracts/account-factory/src/lib.rs).
Compare the discovered WASM's exports with the package interface.

Run these commands from the repository root. Use Git, Bun, Node.js 22.12 or newer,
and ripgrep. The commands create a temporary directory for the raw WASM and
JSON results and make read-only RPC calls.

```bash
set -euo pipefail
report="$PWD/apps/contract/reports/testnet-wasm-stack.md"
work=$(mktemp -d)
cd "$work"
bun add --exact --ignore-scripts @stellar/stellar-sdk@17.5.0
git clone https://github.com/orbitlens/wasm-stack-estimator.git estimator
git -C estimator checkout --detach e8999383bd389d0653cc05d87b27060f1046698f
cat > fetch-wasm.mjs <<'JS'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Address, Networks, xdr } from '@stellar/stellar-sdk'

const endpoint = 'https://soroban-testnet.stellar.org'
async function rpc(method, params = {}) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const { result, error } = await response.json()
  if (error) throw new Error(JSON.stringify(error))
  return result
}

const network = await rpc('getNetwork')
if (network.passphrase !== Networks.TESTNET) throw new Error('Unexpected network')
console.log(JSON.stringify({ observedAt: new Date().toISOString(), ...network }))

async function lookup(keys) {
  const result = await rpc('getLedgerEntries', { keys })
  return {
    ledger: result.latestLedger,
    entries: new Map(result.entries.map((entry) => [entry.key, entry])),
  }
}

function state(entry, ledger) {
  if (!entry) return 'missing'
  if (entry.liveUntilLedgerSeq === undefined) return 'TTL unverified'
  return entry.liveUntilLedgerSeq >= ledger ? 'live' : 'expired/archived'
}

const [, , ...ids] = process.argv
if (!ids.length || ids.length > 100) throw new Error('Pass 1 to 100 contract IDs')
const instanceKeys = ids.map((id) => xdr.LedgerKey.contractData(
  new xdr.LedgerKeyContractData({
    contract: Address.fromString(id).toScAddress(),
    key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: xdr.ContractDataDurability.persistent,
  }),
).toXDR('base64'))
function wasmHash(entry) {
  return entry && xdr.LedgerEntryData.fromXDR(entry.xdr, 'base64')
    .contractData.val.value.executable.wasmHash?.toString()
}

const discovery = await lookup(instanceKeys)
const hashes = instanceKeys.map((key) => wasmHash(discovery.entries.get(key)))
const codeKeys = new Map([...new Set(hashes.filter(Boolean))].map((hash) => [
  hash, xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash })).toXDR('base64'),
]))
const { ledger, entries } = await lookup([...instanceKeys, ...codeKeys.values()])
if (instanceKeys.some((key, i) => {
  return entries.has(key) !== discovery.entries.has(key) ||
    wasmHash(entries.get(key)) !== hashes[i]
})) throw new Error('An instance changed during the lookup. Retry.')

mkdirSync('wasm', { recursive: true })
for (const [hash, key] of codeKeys) {
  const entry = entries.get(key)
  if (!entry) continue
  const { code: bytes } = xdr.LedgerEntryData.fromXDR(entry.xdr, 'base64').contractCode
  if (createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error(`Hash mismatch: ${hash}`)
  if (!Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from('0061736d01000000', 'hex'))) {
    throw new Error(`Invalid WASM header: ${hash}`)
  }
  writeFileSync(`wasm/${hash}.wasm`, bytes)
}

for (const [i, id] of ids.entries()) {
  const instance = entries.get(instanceKeys[i])
  const hash = hashes[i]
  const code = entries.get(codeKeys.get(hash))
  console.log(JSON.stringify({
    id, ledger, hash,
    instanceState: state(instance, ledger),
    instanceTTL: instance?.liveUntilLedgerSeq,
    codeState: hash ? state(code, ledger) : 'no WASM hash',
    codeTTL: code?.liveUntilLedgerSeq,
  }))
}
JS

mapfile -t ids < <(rg -o '\bC[A-Z2-7]{55}\b' "$report" | sort -u)
node fetch-wasm.mjs "${ids[@]}" | tee observations.jsonl

for file in wasm/*.wasm; do
  [ -f "$file" ] || continue
  node estimator/wasm-frames.js "$file" --json > "${file%.wasm}.json"
done
```

For each rerun, use the instance and code states at the printed ledger.
Compare `layout.stackSize`, `layout.memoryPages`, `peak.total`,
`peak.name`, `headroom`, and `warnings` in each estimator JSON file.
A Testnet reset may remove historical entries, and an upgrade may change an
instance's hash. Preserve raw responses and estimator JSON for comparisons
across observation dates.
