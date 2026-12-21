# Governance stack-reservation benchmark

Does the governance contract need the 1 MiB shadow stack that Rust reserves by
default on `wasm32v1-none`? This directory builds the contract twice from the
same revision, once as shipped and once with a smaller reservation. It then
runs real create/vote/close flows against both compiled WASM files in the
Soroban test host and compares what the host meters.

**Result:** a 32 KiB reservation runs every flow with identical results. It
cuts every governance invocation by **131,072 CPU instructions** (6–19% of the
call) and **1 MiB of peak memory** (76–83%). The saving is deterministic. In
fee terms it is small: about 91 stroops per call, because storage writes and
rent dominate the fee. See [Recommendation](#recommendation).

Nothing outside this directory changes. The deployed build, the shared Cargo
profiles, the workspace `Cargo.lock` and the other contracts are untouched.

## Running it

Prerequisites: the Stellar CLI and the Rust toolchain from
`apps/contract/rust-toolchain.toml` (stable with `wasm32v1-none`). The numbers
below were produced with `stellar 30.1.0` and `rustc 1.100.1`.

```bash
cd apps/contract/contracts/governance/bench

./build.sh                 # baseline + control + 32 KiB candidate
cargo test                 # every flow on both artifacts, results must match
cargo test -- --ignored    # same, and rewrites results/measurements.json + probe.json
```

To repeat the probe that finds where the flows start to fail, build extra
candidates first. The ignored test picks up every `artifacts/candidate-<n>.wasm`:

```bash
./build.sh --candidate-only 128
./build.sh --candidate-only 256
./build.sh --candidate-only 384
./build.sh --candidate-only 448
cargo test -- --ignored
```

`./build.sh <bytes>` builds a different main candidate. The size must be a
multiple of 16.

### What the build script guarantees

`stellar contract build` already passes its own flags (`--remap-path-prefix`)
through `CARGO_BUILD_RUSTFLAGS`. Cargo uses only the highest-priority rustflags
source it finds, so adding the linker flag naively would silently drop the
CLI's flags. The candidate would then differ from the baseline in more than its
stack size. The script therefore:

1. clears any `RUSTFLAGS`-style variables inherited from the shell;
2. builds the **baseline** with plain `stellar contract build --package governance --locked`;
3. builds a **control** that restates the CLI's own flags through
   `CARGO_TARGET_WASM32V1_NONE_RUSTFLAGS`, and fails unless its hash equals the
   baseline's;
4. builds the **candidate** with the same flags plus only
   `-C link-arg=-zstack-size=<n>`.

Each build uses its own target directory under `target/wasm/`. Same revision,
same CLI, same release profile, same `wasm-opt` pass. The control check showed
the two independent clean builds are byte-identical. The artifacts contain no
local paths, so the hashes should reproduce with the same toolchain versions.

## Artifacts

From [`results/build.json`](results/build.json) and
[`results/stack-estimate.json`](results/stack-estimate.json):

| | baseline | candidate |
|---|---|---|
| sha256 | `dcb52180d1cb9b3ab0b12ea4b12456571dd663113d4d3100adc511fabd460bf6` | `ce512f742fb9ff0fd876db1b1b41107b2e7fd3c5ce5a84dad5750d0f4249d4de` |
| stack reservation | 1,048,576 B (toolchain default) | 32,768 B |
| layout | stack-first: stack `[0, 1048576)`, data `[1048576, 1049965)` | stack-first: stack `[0, 32768)`, data `[32768, 34157)` |
| initial linear memory | 17 pages = 1,114,112 B | 1 page = 65,536 B |
| `memory.grow` sites | 0 | 0 |
| WASM size | 26,558 B | 26,421 B |

The candidate is 137 bytes smaller as a side effect. Static-data addresses
around 32 KiB need one byte fewer in signed LEB128 than addresses just above
1 MiB, and the code embeds them as `i32.const` immediates.

## Estimator output

[`src/stack.rs`](src/stack.rs) reads the compiled WASM and works out each
function's shadow-stack frame from its prologue
(`global.get $__stack_pointer; i32.const N; i32.sub`). It then sums the frames
along the deepest call path from every exported entry point. Host functions
run natively and use no linear stack, so they count as zero. The full output is
in [`results/stack-estimate.json`](results/stack-estimate.json); both
artifacts give the same estimate, as expected.

| entry point | worst-case stack |
|---|---|
| `cast_vote` | **448 B** |
| `record_vote` | 432 B |
| `add_option` | 352 B |
| `close_round` | 336 B |
| `grant_role` | 256 B |
| `create_round` | 240 B |
| every other export | ≤ 288 B |

- 97 defined functions; 54 of them have a frame (largest: 208 B).
- No recursion, no `call_indirect`, no dynamically sized frames. Every entry
  point is reported as **bounded**, so 448 B is a complete upper bound for
  this binary rather than a sample.

**About the Stellar Expert estimator.** The issue points to the
[Stellar Expert WASM Stack Estimator](https://stellar.expert/blog/wasm-stack-estimator),
which is a web tool. It could not be reached from the environment that
produced these results, so no output from it is recorded here. The local
estimator uses the same method (prologue frame sizes plus the call graph) and
can be scripted. The probe below checks it against the real host. To
cross-check, upload `artifacts/baseline.wasm` to the web tool and compare its
maximum with the 448 B above.

## Probe: where do the flows start to fail?

From [`results/probe.json`](results/probe.json). Each candidate runs the same
flows as the main comparison:

| reservation | all flows | first failing call | static estimate for that call |
|---|---|---|---|
| 128 B | fail | `grant_role` (setup) | 256 B |
| 256 B | fail | `add_option` | 352 B |
| 384 B | fail | `record_vote` | 432 B |
| **448 B** | **pass** | – | – |
| 32,768 B | pass | – | – |

Every failure happens at exactly the call whose static estimate exceeds the
reservation, and 448 B, the estimated maximum, passes. On the paths the flows
exercise, the estimate is tight and never too low.

The failures are clean traps (`Error(Context, InvalidAction)` from the VM),
never wrong results. With the stack-first layout, the only thing below the
stack is address 0. An overflow wraps the pointer to the top of the 32-bit
address space, and the next store traps out of bounds. A reservation that is
too small would make a call fail; it cannot corrupt state.

## Measurements

From [`results/measurements.json`](results/measurements.json). Each row is
one top-level invocation. The host resets the budget before each call.

- **basic:** one round, two options, one vote on each voting path, then close.
- **populated:** 1 KiB round title, 20 options with ~220-byte titles,
  60 recorded votes across all tiers and both directions, 3 self-signed votes,
  then a close that makes `compute_winner` load and compare all 20 options.

Both artifacts return the same values and leave the same final state
(round, every option's tallies, voter count). The test asserts that, and
that ledger writes and event sizes are unchanged.

| scenario | step | CPU baseline | CPU candidate | Δ CPU | peak mem baseline | peak mem candidate | Δ mem | Δ fee (stroops) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| basic | create_round | 695,696 | 564,624 | −18.8% | 1,258,219 | 209,643 | −83.3% | −91 |
| basic | add_option | 834,150 | 703,078 | −15.7% | 1,270,520 | 221,944 | −82.5% | −91 |
| basic | record_vote | 918,563 | 787,491 | −14.3% | 1,279,262 | 230,686 | −82.0% | −91 |
| basic | cast_vote | 908,252 | 777,180 | −14.4% | 1,278,879 | 230,303 | −82.0% | −91 |
| basic | close_round | 837,100 | 706,028 | −15.7% | 1,263,573 | 214,997 | −83.0% | −91 |
| populated | create_round (1 KiB title) | 695,932 | 564,860 | −18.8% | 1,259,162 | 210,586 | −83.3% | −92 |
| populated | add_option (first) | 834,908 | 703,836 | −15.7% | 1,273,549 | 224,973 | −82.3% | −92 |
| populated | add_option (#20) | 905,366 | 774,294 | −14.5% | 1,291,669 | 243,093 | −81.2% | −91 |
| populated | record_vote (first voter) | 1,016,754 | 885,682 | −12.9% | 1,310,181 | 261,605 | −80.0% | −92 |
| populated | record_vote (voter #60) | 1,157,017 | 1,025,945 | −11.3% | 1,358,119 | 309,543 | −77.2% | −91 |
| populated | cast_vote (populated) | 1,189,714 | 1,058,642 | −11.0% | 1,385,136 | 336,560 | −75.7% | −91 |
| populated | close_round (20 options, 63 voters) | 2,132,721 | 2,001,649 | −6.1% | 1,367,965 | 319,389 | −76.7% | −91 |

The absolute delta is identical on every row: **−131,072 instructions and
−1,048,576 bytes**. The host creates a fresh VM instance for each invocation
and charges `MemAlloc` for the module's initial linear memory. That is
17 pages versus 1, a difference of exactly 16 × 65,536 bytes, and the CPU
delta is that byte count divided by 8. So the saving is a fixed cost per
instantiation. Every direct call pays it, and so does every cross-contract
call into governance.

Soroban metering is a deterministic model, not a wall-clock timer, so there is
no run-to-run noise to separate from. Re-running produces byte-identical
result files.

The fee delta is the instruction component only (about 7 stroops per 10,000
instructions in the SDK's mainnet fee snapshot). Against estimated fees of
2.2M–18M stroops per call, which are dominated by persistent writes and rent,
it is around 0.001–0.004%. Peak memory is not charged as a fee. It only
counts against the per-transaction memory limit (40 MiB on mainnet).

## Safety margin

- **Estimate:** 448 B worst case over all 30 exported functions.
- **Reservation:** 32,768 B, **73×** the estimate.
- **Why 32 KiB and not smaller:** linear memory is allocated in whole 64 KiB
  pages. The stack sits below 1,389 B of static data, so any reservation from
  448 B up to about 64,144 B produces the same single page and exactly the
  same cost. Going lower buys nothing. 32 KiB takes the margin for free and
  still leaves about 30 KiB for static data to grow before a second page is
  needed.
- **No heap:** the binary has no `memory.grow`. Nothing competes with the stack
  for that page, and the initial page is all the memory the contract ever has.
- **Inputs do not move the stack:** strings, vectors and maps such as titles
  are host objects; the contract handles them by reference. The 1 KiB title
  and the 20-option round used exactly the same code paths as the small ones.
- **Nesting:** Soroban does not allow re-entrancy, and each contract instance
  has its own linear memory. A cross-contract call (for example
  `cast_vote` → reputation) never stacks a second governance frame on the
  same memory.
- **Failure mode:** an overflow traps; see the probe above.

## Estimator limitations

- **One binary only.** Frame sizes come from this exact build. A different
  `rustc`, `soroban-sdk`, optimisation level or any change to the governance
  sources can change them. Re-run `./build.sh` and check the margin before
  adopting a reservation for a new build.
- **Pattern-based frames.** Frames are recognised from LLVM's constant
  `__stack_pointer` decrement. A function that writes the stack pointer any
  other way is reported under `dynamic_frames` and makes its entry points
  unbounded. There are none in this build.
- **Recursion and indirect calls.** A recursive cycle is counted once and
  marked unbounded. `call_indirect` targets are resolved by signature against
  the function table. Neither occurs here, but a future build could introduce
  them.
- **Stack pointer identification.** Symbol names are stripped from release
  builds, so the estimator assumes `__stack_pointer` is the first mutable
  `i32` global, which is what LLVM emits. Function names in the report are
  export names where available and `func[N]` indices otherwise.
- **Static, not dynamic.** The estimate is an upper bound over every path,
  including ones no test reaches. The probe confirms it on the paths the flows
  exercise, not on every path.

Measurement caveats:

- The SDK test host runs the same metering code as the network host, but
  `fee()` uses the SDK's hard-coded mainnet fee snapshot (2026-07-10). It also
  leaves out transaction-envelope costs, which are identical for both
  artifacts.
- `cast_vote` talks to a native mock of the Reputation contract. Its share of
  the cost is not representative, but it is the same for both artifacts.
- Linear-memory bytes per call come from the test host's
  `get_wasm_mem_alloc()` tracker, reached through the SDK's hidden
  `Env::host()` accessor. Only this bench uses it.

## Recommendation

There is a measurable improvement, and the evidence is conclusive. The
saving shows up on every call, the size matches the change in initial memory
exactly, no metric gets worse, and results and ledger effects are identical.
The recommended reservation for governance is **32 KiB**.

This change deliberately keeps the baseline build as it is, since the issue
scopes it to the experiment. A follow-up would adopt the reservation for
governance only. One option that does not touch shared profiles or other
contracts is a `build.rs` in the governance crate that emits
`cargo:rustc-link-arg=-zstack-size=32768` when building for `wasm32`. That
follow-up should re-run this bench to confirm the new build matches the
candidate's layout before anything is deployed.

## Files

| path | purpose |
|---|---|
| `build.sh` | builds baseline, control and candidate; writes `results/build.json` and `results/stack-estimate.json` |
| `src/wasm.rs` | minimal WASM reader (memory, globals, exports, data, code) |
| `src/stack.rs` | static shadow-stack estimator |
| `src/json.rs` | writes result files in the repository's Biome JSON format |
| `src/bin/wasm-report.rs` | layout and estimate report used by `build.sh` |
| `tests/flows.rs` | create/vote/close flows against both artifacts, plus the probe |
| `results/` | committed raw outputs behind every number in this file |
| `artifacts/`, `target/` | build outputs (git-ignored) |
