//! Governance stack-reservation benchmark.
//!
//! This crate is not deployed. It holds the tooling behind
//! `contracts/governance/bench`:
//!
//! * [`wasm`] reads the memory layout of a compiled contract,
//! * [`stack`] statically estimates shadow-stack usage per entry point,
//! * [`json`] writes the committed result files in the repository's format.
//!
//! The end-to-end measurements live in `tests/flows.rs`, which runs the real
//! baseline and candidate WASM artifacts under the Soroban test host.

pub mod json;
pub mod stack;
pub mod wasm;
