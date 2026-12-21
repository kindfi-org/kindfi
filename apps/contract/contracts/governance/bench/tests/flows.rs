//! Runs representative governance flows against the compiled baseline and
//! candidate WASM artifacts and compares what the Soroban host meters.
//!
//! `cargo test` asserts that every flow succeeds on both artifacts with
//! identical return values and final state. `cargo test -- --ignored` also
//! rewrites `results/measurements.json` and `results/probe.json`.
//!
//! The governance crate's own unit tests register the native Rust type, which
//! never instantiates a VM or touches linear memory. Here the contract is
//! registered from WASM bytes, so instantiation, linear-memory allocation and
//! the shadow stack are all part of every measured call.

use std::fmt::Debug;
use std::fs;
use std::path::{Path, PathBuf};

use governance_stack_bench::json::Value;
use soroban_sdk::testutils::{Address as _, EnvTestConfig, Ledger as _};
use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, Address, Bytes, Env,
    String as SorobanString, Symbol,
};

// ============================================================================
// Governance ABI mirror
// ============================================================================
//
// Field names and discriminants must match apps/contract/contracts/governance
// /src/types.rs; the host converts by name, so any drift fails loudly on the
// first call that returns the type.

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum RoundStatus {
    Upcoming = 0,
    Active = 1,
    Ended = 2,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum VoteType {
    Up = 0,
    Down = 1,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum NftTier {
    Rookie = 0,
    Bronze = 1,
    Silver = 2,
    Gold = 3,
    Diamond = 4,
}

impl NftTier {
    fn weight(self) -> u32 {
        match self {
            NftTier::Rookie => 0,
            NftTier::Bronze => 1,
            NftTier::Silver => 3,
            NftTier::Gold => 5,
            NftTier::Diamond => 10,
        }
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GovernanceRound {
    pub round_id: u32,
    pub title: SorobanString,
    pub status: RoundStatus,
    pub start_ledger: u32,
    pub end_ledger: u32,
    pub fund_amount: i128,
    pub winner_option_id: Option<u32>,
    pub option_count: u32,
    pub created_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GovernanceOption {
    pub option_id: u32,
    pub round_id: u32,
    pub title: SorobanString,
    pub upvote_weight: u32,
    pub downvote_weight: u32,
    pub vote_count: u32,
}

#[allow(dead_code)]
#[contractclient(name = "GovernanceClient")]
pub trait Governance {
    fn create_round(
        env: Env,
        caller: Address,
        title: SorobanString,
        start_ledger: u32,
        end_ledger: u32,
        fund_amount: i128,
    ) -> u32;
    fn add_option(env: Env, caller: Address, round_id: u32, title: SorobanString) -> u32;
    fn close_round(env: Env, caller: Address, round_id: u32) -> Option<u32>;
    fn record_vote(
        env: Env,
        caller: Address,
        voter: Address,
        round_id: u32,
        option_id: u32,
        vote_type: VoteType,
        tier: NftTier,
    ) -> u32;
    fn cast_vote(
        env: Env,
        voter: Address,
        round_id: u32,
        option_id: u32,
        vote_type: VoteType,
    ) -> u32;
    fn grant_role(env: Env, account: Address, role: Symbol, caller: Address);
    fn get_round(env: Env, round_id: u32) -> Option<GovernanceRound>;
    fn get_option(env: Env, round_id: u32, option_id: u32) -> Option<GovernanceOption>;
    fn get_voter_count(env: Env, round_id: u32) -> u32;
}

/// Stand-in for the Reputation contract so `cast_vote` can resolve a tier.
/// It is native, so it adds no VM or linear-memory cost of its own.
#[contract]
pub struct MockReputation;

#[contractimpl]
impl MockReputation {
    pub fn get_level(_env: Env, _user: Address) -> u32 {
        3 // Gold, weight 5
    }
}

const CAST_VOTE_WEIGHT: u32 = 5;

// ============================================================================
// Artifacts
// ============================================================================

struct Artifact {
    label: String,
    wasm: Vec<u8>,
}

fn bench_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn load(label: &str, path: &Path) -> Artifact {
    let wasm = fs::read(path).unwrap_or_else(|e| {
        panic!(
            "cannot read {} ({e}); run ./build.sh in {} first",
            path.display(),
            bench_dir().display()
        )
    });
    Artifact {
        label: label.to_owned(),
        wasm,
    }
}

fn baseline() -> Artifact {
    load("baseline", &bench_dir().join("artifacts/baseline.wasm"))
}

fn candidate() -> Artifact {
    load("candidate", &bench_dir().join("artifacts/candidate.wasm"))
}

/// Extra candidates produced by `./build.sh --candidate-only <n>`, smallest first.
fn probe_candidates() -> Vec<(u32, Artifact)> {
    let Ok(entries) = fs::read_dir(bench_dir().join("artifacts")) else {
        return Vec::new();
    };
    let mut found: Vec<(u32, Artifact)> = entries
        .filter_map(|entry| {
            let path = entry.ok()?.path();
            let size = path
                .file_name()?
                .to_str()?
                .strip_prefix("candidate-")?
                .strip_suffix(".wasm")?
                .parse()
                .ok()?;
            Some((size, load(&format!("candidate-{size}"), &path)))
        })
        .collect();
    found.sort_by_key(|(size, _)| *size);
    found
}

// ============================================================================
// Measurement
// ============================================================================

/// What the host metered for one top-level invocation.
#[derive(Clone, Debug)]
struct Sample {
    scenario: &'static str,
    step: String,
    instructions: i64,
    mem_bytes: i64,
    linear_memory_bytes: u64,
    write_entries: u32,
    write_bytes: u32,
    events_bytes: u32,
    fee_total: i64,
}

impl Sample {
    fn key(&self) -> (&'static str, &str) {
        (self.scenario, &self.step)
    }

    fn to_json(&self) -> Value {
        Value::object()
            .with("instructions", self.instructions)
            .with("mem_bytes", self.mem_bytes)
            .with("linear_memory_bytes", self.linear_memory_bytes)
            .with("write_entries", self.write_entries)
            .with("write_bytes", self.write_bytes)
            .with("events_bytes", self.events_bytes)
            .with("fee_total_stroops", self.fee_total)
    }
}

/// Everything a scenario produced: metered samples plus a transcript of
/// return values and final state used to prove both artifacts behave alike.
#[derive(Default)]
struct Run {
    samples: Vec<Sample>,
    transcript: Vec<String>,
}

struct Bench {
    env: Env,
    contract: Address,
    admin: Address,
    recorder: Address,
    scenario: &'static str,
    run: Run,
}

type Step<T> = std::result::Result<T, String>;

impl Bench {
    const START_LEDGER: u32 = 1_000;

    fn deploy(artifact: &Artifact, scenario: &'static str) -> Step<Self> {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        // The constructor's `admin.require_auth()` is not a root invocation
        // when the contract is registered from WASM bytes.
        env.mock_all_auths_allowing_non_root_auth();
        env.ledger().set_sequence_number(Self::START_LEDGER);
        env.ledger().set_timestamp(1_750_000_000);

        let admin = Address::generate(&env);
        let recorder = Address::generate(&env);
        let reputation = env.register(MockReputation, ());
        let contract = env.register(artifact.wasm.as_slice(), (&admin, &reputation));

        let bench = Self {
            env,
            contract,
            admin,
            recorder,
            scenario,
            run: Run::default(),
        };
        let gov = bench.client();
        let admin_role = Symbol::new(&bench.env, "admin");
        let recorder_role = Symbol::new(&bench.env, "recorder");
        settle(
            "grant admin",
            gov.try_grant_role(&bench.admin, &admin_role, &bench.admin),
        )?;
        settle(
            "grant recorder",
            gov.try_grant_role(&bench.recorder, &recorder_role, &bench.admin),
        )?;
        Ok(bench)
    }

    fn client(&self) -> GovernanceClient<'_> {
        GovernanceClient::new(&self.env, &self.contract)
    }

    /// Record what the host metered for the invocation that just returned.
    /// Must run before any other invocation, since the budget resets per call.
    fn sample(&mut self, step: String) {
        let estimate = self.env.cost_estimate();
        let resources = estimate.resources();
        let linear_memory_bytes = self
            .env
            .host()
            .budget_cloned()
            .get_wasm_mem_alloc()
            .expect("testutils host tracks wasm memory");
        self.run.samples.push(Sample {
            scenario: self.scenario,
            step,
            instructions: resources.instructions,
            mem_bytes: resources.mem_bytes,
            linear_memory_bytes,
            write_entries: resources.write_entries,
            write_bytes: resources.write_bytes,
            events_bytes: resources.contract_events_size_bytes,
            fee_total: estimate.fee().total,
        });
    }

    /// Keep a value in the transcript that both artifacts must agree on.
    fn note(&mut self, what: &str, value: impl Debug) {
        self.run
            .transcript
            .push(format!("{}/{what}: {value:?}", self.scenario));
    }

    fn create_round(&mut self, step: &str, title: &str, duration: u32) -> Step<u32> {
        let title = SorobanString::from_str(&self.env, title);
        let start = self.env.ledger().sequence();
        let result = self.client().try_create_round(
            &self.admin,
            &title,
            &start,
            &(start + duration),
            &25_000_000_000_i128,
        );
        self.finish(step, result)
    }

    fn add_option(&mut self, step: &str, round_id: u32, title: &str) -> Step<u32> {
        let title = SorobanString::from_str(&self.env, title);
        let result = self.client().try_add_option(&self.admin, &round_id, &title);
        self.finish(step, result)
    }

    fn record_vote(
        &mut self,
        step: &str,
        round_id: u32,
        option_id: u32,
        vote_type: VoteType,
        tier: NftTier,
    ) -> Step<u32> {
        let voter = Address::generate(&self.env);
        let result = self.client().try_record_vote(
            &self.recorder,
            &voter,
            &round_id,
            &option_id,
            &vote_type,
            &tier,
        );
        self.finish(step, result)
    }

    fn cast_vote(&mut self, step: &str, round_id: u32, option_id: u32) -> Step<u32> {
        let voter = Address::generate(&self.env);
        let result = self
            .client()
            .try_cast_vote(&voter, &round_id, &option_id, &VoteType::Up);
        self.finish(step, result)
    }

    fn close_round(&mut self, step: &str, round_id: u32) -> Step<Option<u32>> {
        let end = self
            .client()
            .try_get_round(&round_id)
            .ok()
            .and_then(Result::ok)
            .flatten()
            .ok_or_else(|| format!("{step}: round {round_id} missing before close"))?
            .end_ledger;
        self.env.ledger().set_sequence_number(end);
        let result = self.client().try_close_round(&self.admin, &round_id);
        self.finish(step, result)
    }

    /// Unwrap a `try_` result and, when `step` is non-empty, sample it.
    fn finish<T: Debug, C: Debug, E: Debug>(
        &mut self,
        step: &str,
        result: std::result::Result<std::result::Result<T, C>, E>,
    ) -> Step<T> {
        let value = settle(step, result)?;
        if !step.is_empty() {
            self.sample(step.to_owned());
        }
        self.note(if step.is_empty() { "unmeasured" } else { step }, &value);
        Ok(value)
    }

    /// Snapshot the round and every option into the transcript.
    fn note_final_state(&mut self, round_id: u32) -> Step<()> {
        let gov = self.client();
        let round = settle("get_round", gov.try_get_round(&round_id))?
            .ok_or_else(|| format!("round {round_id} disappeared"))?;
        let voters = settle("get_voter_count", gov.try_get_voter_count(&round_id))?;
        let options = (0..round.option_count)
            .map(|id| settle("get_option", gov.try_get_option(&round_id, &id)))
            .collect::<Step<Vec<_>>>()?;
        self.note("round", &round);
        self.note("voters", voters);
        self.note("options", &options);
        Ok(())
    }
}

fn settle<T, C: Debug, E: Debug>(
    step: &str,
    result: std::result::Result<std::result::Result<T, C>, E>,
) -> Step<T> {
    match result {
        Ok(Ok(value)) => Ok(value),
        Ok(Err(conversion)) => Err(format!("{step}: could not decode result: {conversion:?}")),
        Err(error) => Err(format!("{step}: invocation failed: {error:?}")),
    }
}

// ============================================================================
// Scenarios
// ============================================================================

/// One round, two options, a vote through each voting path, then close.
fn basic_round(artifact: &Artifact) -> Step<Run> {
    let mut bench = Bench::deploy(artifact, "basic")?;
    let round = bench.create_round("create_round", "Q3 community fund", 100)?;
    let first = bench.add_option("add_option", round, "Clean water for Limon")?;
    let second = bench.add_option("", round, "School meals in Cartago")?;

    let weight = bench.record_vote("record_vote", round, first, VoteType::Up, NftTier::Silver)?;
    expect_eq("record_vote weight", weight, NftTier::Silver.weight())?;
    let weight = bench.cast_vote("cast_vote", round, second)?;
    expect_eq("cast_vote weight", weight, CAST_VOTE_WEIGHT)?;

    let winner = bench.close_round("close_round", round)?;
    expect_eq("basic winner", winner, Some(second))?;
    bench.note_final_state(round)?;
    Ok(bench.run)
}

const POPULATED_OPTIONS: u32 = 20;
const POPULATED_VOTERS: u32 = 60;

/// A busy round: 20 options with long titles and 60 recorded votes across all
/// tiers and both directions, plus self-signed votes. Closing it makes
/// `compute_winner` load and compare every option, the deepest loop in the
/// contract.
fn populated_round(artifact: &Artifact) -> Step<Run> {
    let mut bench = Bench::deploy(artifact, "populated")?;
    let long_title = "Community allocation round with an intentionally long title ".repeat(16);
    let round = bench.create_round("create_round (1 KiB title)", &long_title, 2_000)?;

    for i in 0..POPULATED_OPTIONS {
        let step = match i {
            0 => "add_option (first)".to_owned(),
            i if i == POPULATED_OPTIONS - 1 => format!("add_option (#{})", i + 1),
            _ => String::new(),
        };
        let title = format!(
            "Option {i:02}: {}",
            "redistribute to a verified project ".repeat(6)
        );
        let id = bench.add_option(&step, round, &title)?;
        expect_eq("option id", id, i)?;
    }

    const TIERS: [NftTier; 4] = [
        NftTier::Bronze,
        NftTier::Silver,
        NftTier::Gold,
        NftTier::Diamond,
    ];
    let mut upvotes = [0u32; POPULATED_OPTIONS as usize];
    for v in 0..POPULATED_VOTERS {
        // Spread votes unevenly so the winner is not simply the last option.
        let option = (v * 7 + v / 3) % POPULATED_OPTIONS;
        let tier = TIERS[(v % 4) as usize];
        let vote_type = if v % 5 == 4 {
            VoteType::Down
        } else {
            VoteType::Up
        };
        let step = match v {
            0 => "record_vote (first voter)".to_owned(),
            v if v == POPULATED_VOTERS - 1 => format!("record_vote (voter #{})", v + 1),
            _ => String::new(),
        };
        let weight = bench.record_vote(&step, round, option, vote_type, tier)?;
        if vote_type == VoteType::Up {
            upvotes[option as usize] += weight;
        }
    }

    for (i, option) in [3u32, 11, 19].into_iter().enumerate() {
        let step = if i == 0 { "cast_vote (populated)" } else { "" };
        bench.cast_vote(step, round, option)?;
        upvotes[option as usize] += CAST_VOTE_WEIGHT;
    }

    // The contract keeps the first option to reach the highest weight.
    let best = *upvotes.iter().max().unwrap_or(&0);
    let expected = upvotes
        .iter()
        .position(|w| *w == best && best > 0)
        .map(|i| i as u32);

    let winner = bench.close_round("close_round (20 options, 63 voters)", round)?;
    expect_eq("populated winner", winner, expected)?;
    bench.note_final_state(round)?;
    Ok(bench.run)
}

fn expect_eq<T: PartialEq + Debug>(what: &str, actual: T, expected: T) -> Step<()> {
    if actual == expected {
        Ok(())
    } else {
        Err(format!("{what}: expected {expected:?}, got {actual:?}"))
    }
}

fn run_all(artifact: &Artifact) -> Step<Run> {
    let mut all = Run::default();
    for scenario in [basic_round, populated_round] {
        let run = scenario(artifact).map_err(|e| format!("{}: {e}", artifact.label))?;
        all.samples.extend(run.samples);
        all.transcript.extend(run.transcript);
    }
    Ok(all)
}

/// Run both artifacts and check they agree on every return value and on the
/// final state. Returns the two runs for reporting.
fn compare() -> (Artifact, Run, Artifact, Run) {
    let (base, cand) = (baseline(), candidate());
    let base_run = run_all(&base).unwrap_or_else(|e| panic!("{e}"));
    let cand_run = run_all(&cand).unwrap_or_else(|e| panic!("{e}"));
    assert_eq!(
        base_run.transcript, cand_run.transcript,
        "baseline and candidate disagree on results or final state"
    );
    let base_keys: Vec<_> = base_run.samples.iter().map(Sample::key).collect();
    let cand_keys: Vec<_> = cand_run.samples.iter().map(Sample::key).collect();
    assert_eq!(
        base_keys, cand_keys,
        "both artifacts must measure the same steps"
    );
    (base, base_run, cand, cand_run)
}

// ============================================================================
// Tests
// ============================================================================

#[test]
fn both_artifacts_complete_every_flow_identically() {
    let (_, base_run, _, cand_run) = compare();

    for (b, c) in base_run.samples.iter().zip(&cand_run.samples) {
        // Storage and events depend only on contract logic, never on the stack.
        assert_eq!(
            (b.write_entries, b.write_bytes, b.events_bytes),
            (c.write_entries, c.write_bytes, c.events_bytes),
            "{}/{}: ledger footprint changed",
            b.scenario,
            b.step
        );
        // The candidate must never need more linear memory than the baseline.
        assert!(
            c.linear_memory_bytes <= b.linear_memory_bytes,
            "{}/{}: candidate allocated more linear memory",
            b.scenario,
            b.step
        );
    }
}

#[test]
#[ignore = "rewrites results/measurements.json and results/probe.json"]
fn record_results() {
    let (base, base_run, cand, cand_run) = compare();
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    let sha = |a: &Artifact| {
        let digest = env
            .crypto()
            .sha256(&Bytes::from_slice(&env, &a.wasm))
            .to_array();
        digest
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
    };

    let steps = base_run
        .samples
        .iter()
        .zip(&cand_run.samples)
        .map(|(b, c)| {
            Value::object()
                .with("scenario", b.scenario)
                .with("step", b.step.as_str())
                .with("baseline", b.to_json())
                .with("candidate", c.to_json())
                .with(
                    "delta",
                    Value::object()
                        .with("instructions", c.instructions - b.instructions)
                        .with("mem_bytes", c.mem_bytes - b.mem_bytes)
                        .with(
                            "linear_memory_bytes",
                            c.linear_memory_bytes as i64 - b.linear_memory_bytes as i64,
                        )
                        .with("fee_total_stroops", c.fee_total - b.fee_total),
                )
        })
        .collect::<Vec<_>>();

    let measurements = Value::object()
        .with(
            "host",
            "soroban-sdk 28.0.0 testutils (soroban-env-host 28.0.2)",
        )
        .with(
            "artifacts",
            vec![
                Value::object()
                    .with("label", "baseline")
                    .with("sha256", sha(&base)),
                Value::object()
                    .with("label", "candidate")
                    .with("sha256", sha(&cand)),
            ],
        )
        .with("steps", steps);
    write_result("measurements.json", &measurements);

    // Probe: which of the extra candidate sizes still run every flow?
    let probes = probe_candidates()
        .into_iter()
        .map(|(size, artifact)| {
            let outcome = run_all(&artifact).and_then(|run| {
                if run.transcript == base_run.transcript {
                    Ok(())
                } else {
                    Err("completed but diverged from baseline".to_owned())
                }
            });
            Value::object()
                .with("stack_bytes", size)
                .with("sha256", sha(&artifact))
                .with("all_flows_pass", outcome.is_ok())
                .with("first_failure", outcome.err())
        })
        .collect::<Vec<_>>();
    write_result("probe.json", &Value::object().with("candidates", probes));
}

fn write_result(name: &str, value: &Value) {
    let path = bench_dir().join("results").join(name);
    fs::write(&path, value.to_pretty())
        .unwrap_or_else(|e| panic!("cannot write {}: {e}", path.display()));
}
