#!/usr/bin/env bash
#
# Build the governance contract twice from the same checkout: once exactly as
# `stellar contract build` produces it (baseline) and once with a smaller
# shadow-stack reservation (candidate). Nothing else differs between the two.
#
# Usage:
#   ./build.sh                       baseline + control + candidate (default size)
#   ./build.sh <stack-bytes>         same, with an explicit candidate size
#   ./build.sh --candidate-only <n>  only build artifacts/candidate-<n>.wasm
#                                    (used to probe where the flows start to trap)
#
# Outputs (artifacts/ is git-ignored, results/ is committed):
#   artifacts/baseline.wasm, artifacts/candidate.wasm, artifacts/candidate-<n>.wasm
#   results/build.json            hashes, sizes, toolchain and source revision
#   results/stack-estimate.json   memory layout + static stack estimate
#
# Why three builds: the CLI passes its own flags through CARGO_BUILD_RUSTFLAGS,
# and Cargo uses only the highest-priority rustflags source it finds. Adding the
# linker flag through CARGO_TARGET_WASM32V1_NONE_RUSTFLAGS would therefore drop
# the CLI's flags unless we repeat them. The "control" build repeats them
# without the stack flag and must hash identically to the baseline; that proves
# the override path itself does not change the artifact.

set -euo pipefail

# 32 KiB keeps the stack plus the contract's static data inside a single
# 64 KiB page. See README.md for how this was chosen.
DEFAULT_STACK_BYTES=32768

BENCH_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTRACT_ROOT="$(cd "$BENCH_DIR/../../.." && pwd)"
ARTIFACTS="$BENCH_DIR/artifacts"
RESULTS="$BENCH_DIR/results"
BUILD_ROOT="$BENCH_DIR/target/wasm"
TARGET_FLAGS_VAR=CARGO_TARGET_WASM32V1_NONE_RUSTFLAGS

die() {
  echo "error: $*" >&2
  exit 1
}

candidate_only=false
if [[ "${1:-}" == "--candidate-only" ]]; then
  candidate_only=true
  shift
  [[ $# -eq 1 ]] || die "--candidate-only needs a stack size in bytes"
fi
stack_bytes="${1:-$DEFAULT_STACK_BYTES}"

# The linker wants a 16-byte aligned stack; anything above 1 MiB is larger than
# the toolchain default and pointless for this experiment.
[[ "$stack_bytes" =~ ^[0-9]+$ ]] || die "stack size must be a whole number of bytes, got '$stack_bytes'"
(( stack_bytes >= 16 && stack_bytes <= 1048576 )) || die "stack size must be between 16 and 1048576 bytes"
(( stack_bytes % 16 == 0 )) || die "stack size must be a multiple of 16"

for tool in stellar cargo rustc sha256sum git; do
  command -v "$tool" >/dev/null || die "'$tool' is required but not on PATH"
done

# Start from a clean slate so flags from the caller's shell cannot leak into
# one build and not the other.
unset RUSTFLAGS CARGO_ENCODED_RUSTFLAGS CARGO_BUILD_RUSTFLAGS "$TARGET_FLAGS_VAR"

# The flags the CLI would inject on its own, e.g. --remap-path-prefix.
cli_rustflags="$(
  cd "$CONTRACT_ROOT" &&
    stellar contract build --package governance --print-commands-only 2>/dev/null |
    sed -n 's/^CARGO_BUILD_RUSTFLAGS=\([^ ]*\) .*/\1/p' | tail -n 1
)"
[[ -n "$cli_rustflags" ]] ||
  die "could not read CARGO_BUILD_RUSTFLAGS from 'stellar contract build --print-commands-only'; the CLI output format may have changed"

# build <name> [extra rustflags...]
# Builds into an isolated target dir and copies the wasm to artifacts/<name>.wasm.
build() {
  local name="$1"
  shift
  local target_dir="$BUILD_ROOT/$name"
  local out_dir="$target_dir/out"
  rm -rf "$out_dir"
  echo "==> building $name" >&2
  (
    cd "$CONTRACT_ROOT"
    if [[ $# -gt 0 ]]; then
      export "$TARGET_FLAGS_VAR=$*"
    fi
    CARGO_TARGET_DIR="$target_dir" stellar contract build \
      --package governance --locked --out-dir "$out_dir" >&2
  )
  [[ -f "$out_dir/governance.wasm" ]] || die "$name build did not produce governance.wasm"
  cp "$out_dir/governance.wasm" "$ARTIFACTS/$name.wasm"
}

sha() {
  sha256sum "$1" | cut -d' ' -f1
}

mkdir -p "$ARTIFACTS" "$RESULTS"
candidate_name="candidate-$stack_bytes"
build "$candidate_name" "$cli_rustflags" "-C link-arg=-zstack-size=$stack_bytes"

if $candidate_only; then
  echo "candidate-$stack_bytes sha256 $(sha "$ARTIFACTS/$candidate_name.wasm")" >&2
  exit 0
fi

build baseline
build control "$cli_rustflags"

baseline_sha="$(sha "$ARTIFACTS/baseline.wasm")"
control_sha="$(sha "$ARTIFACTS/control.wasm")"
[[ "$baseline_sha" == "$control_sha" ]] ||
  die "control build ($control_sha) differs from baseline ($baseline_sha); the rustflags override is not neutral"
rm "$ARTIFACTS/control.wasm"
cp "$ARTIFACTS/$candidate_name.wasm" "$ARTIFACTS/candidate.wasm"
candidate_sha="$(sha "$ARTIFACTS/candidate.wasm")"

# Record the governance sources the artifacts came from. "dirty" covers any
# uncommitted change under apps/contract other than this bench directory.
revision="$(git -C "$CONTRACT_ROOT" rev-parse HEAD)"
dirty=false
git -C "$CONTRACT_ROOT" diff --quiet HEAD -- . ':(exclude)contracts/governance/bench' || dirty=true
stellar_version="$(stellar --version 2>/dev/null | head -n 1)"
rustc_version="$(rustc --version)"

cat >"$RESULTS/build.json" <<EOF
{
	"source_revision": "$revision",
	"source_dirty": $dirty,
	"stellar_cli": "$stellar_version",
	"rustc": "$rustc_version",
	"command": "stellar contract build --package governance --locked",
	"candidate_extra_rustflags": "-C link-arg=-zstack-size=$stack_bytes",
	"control_matches_baseline": true,
	"artifacts": [
		{
			"label": "baseline",
			"sha256": "$baseline_sha",
			"wasm_bytes": $(wc -c <"$ARTIFACTS/baseline.wasm"),
			"stack_reservation": "toolchain default"
		},
		{
			"label": "candidate",
			"sha256": "$candidate_sha",
			"wasm_bytes": $(wc -c <"$ARTIFACTS/candidate.wasm"),
			"stack_reservation": "$stack_bytes"
		}
	]
}
EOF

echo "==> inspecting artifacts" >&2
cargo run --quiet --release --manifest-path "$BENCH_DIR/Cargo.toml" --bin wasm-report -- \
  "baseline=$ARTIFACTS/baseline.wasm" "candidate=$ARTIFACTS/candidate.wasm" \
  >"$RESULTS/stack-estimate.json"

echo "baseline  sha256 $baseline_sha" >&2
echo "candidate sha256 $candidate_sha (stack $stack_bytes bytes)" >&2
