//! Print the memory layout and static stack estimate of compiled artifacts.
//!
//! Usage: `wasm-report <label>=<path.wasm> [<label>=<path.wasm> ...]`
//!
//! JSON goes to stdout (see `results/stack-estimate.json`); a short readable
//! summary goes to stderr.

use std::process::ExitCode;

use governance_stack_bench::json::Value;
use governance_stack_bench::stack::{self, Estimate};
use governance_stack_bench::wasm::{Module, PAGE_BYTES};

struct Layout {
    min_pages: u32,
    max_pages: Option<u32>,
    stack_pointer_init: i64,
    data_start: Option<u32>,
    data_end: Option<u32>,
    stack_first: bool,
    stack_reserved: i64,
}

fn layout(module: &Module<'_>, estimate: &Estimate) -> Layout {
    let active = module
        .data
        .iter()
        .filter_map(|d| d.offset.map(|o| (o, o + d.len)));
    let data_start = active.clone().map(|(start, _)| start).min();
    let data_end = active.map(|(_, end)| end).max();
    let sp = estimate.stack_pointer_init;
    // `--stack-first` puts the stack at [0, sp) with data above it; otherwise
    // the stack sits between the end of static data and `sp`.
    let stack_first = data_start.is_none_or(|start| i64::from(start) >= sp);
    let stack_reserved = if stack_first {
        sp
    } else {
        let data_floor = module
            .exported_global("__data_end")
            .or(data_end.map(i64::from))
            .unwrap_or(0);
        sp - data_floor
    };
    Layout {
        min_pages: module.memory.map_or(0, |m| m.min),
        max_pages: module.memory.and_then(|m| m.max),
        stack_pointer_init: sp,
        data_start,
        data_end,
        stack_first,
        stack_reserved,
    }
}

fn report(label: &str, path: &str) -> Result<Value, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("{label}: cannot read {path}: {e}"))?;
    let module = Module::parse(&bytes).map_err(|e| format!("{label}: {e}"))?;
    let estimate = stack::estimate(&module).map_err(|e| format!("{label}: {e}"))?;
    let layout = layout(&module, &estimate);
    let deepest = estimate.deepest();
    let max_bytes = estimate.max_bytes();

    let margin = if max_bytes > 0 {
        format!("{:.1}x", layout.stack_reserved as f64 / max_bytes as f64)
    } else {
        "n/a".to_owned()
    };

    eprintln!(
        "{label}: {} bytes, {} page(s) = {} bytes initial memory, stack reserved {} bytes ({}), \
         estimated peak {} bytes via {} ({}), margin {margin}",
        bytes.len(),
        layout.min_pages,
        u64::from(layout.min_pages) * PAGE_BYTES,
        layout.stack_reserved,
        if layout.stack_first {
            "stack-first"
        } else {
            "data-first"
        },
        max_bytes,
        deepest.map_or("-", |d| d.name.as_str()),
        if estimate.is_bounded() {
            "bounded"
        } else {
            "NOT bounded"
        },
    );

    let entries = estimate
        .entries
        .iter()
        .map(|e| {
            Value::object()
                .with("entry", e.name.as_str())
                .with("bytes", e.bytes)
                .with("bounded", e.bounded)
        })
        .collect::<Vec<_>>();
    let frames = estimate
        .largest_frames
        .iter()
        .map(|(name, bytes)| {
            Value::object()
                .with("function", name.as_str())
                .with("bytes", *bytes)
        })
        .collect::<Vec<_>>();
    let names = |list: &[String]| {
        list.iter()
            .map(|n| Value::object().with("function", n.as_str()))
            .collect::<Vec<_>>()
    };

    Ok(Value::object()
        .with("label", label)
        .with("wasm_bytes", bytes.len() as u64)
        .with(
            "memory",
            Value::object()
                .with("min_pages", layout.min_pages)
                .with("max_pages", layout.max_pages)
                .with("initial_bytes", u64::from(layout.min_pages) * PAGE_BYTES)
                .with("stack_pointer_init", layout.stack_pointer_init)
                .with("stack_first", layout.stack_first)
                .with("stack_reserved_bytes", layout.stack_reserved)
                .with("data_start", layout.data_start)
                .with("data_end", layout.data_end)
                .with("memory_grow_functions", estimate.memory_grow_functions),
        )
        .with(
            "stack_estimate",
            Value::object()
                .with("max_bytes", max_bytes)
                .with("deepest_entry", deepest.map(|d| d.name.clone()))
                .with("deepest_path", deepest.map(|d| d.path.join(" > ")))
                .with("bounded", estimate.is_bounded())
                .with("reserved_over_estimate", margin)
                .with("defined_functions", estimate.defined_functions)
                .with("functions_with_frames", estimate.functions_with_frames)
                .with("indirect_call_functions", estimate.indirect_call_functions)
                .with(
                    "indirect_targets_resolved",
                    estimate.indirect_targets_resolved,
                )
                .with("dynamic_frames", names(&estimate.dynamic_frames))
                .with("recursive_functions", names(&estimate.recursive_functions))
                .with("largest_frames", frames)
                .with("entries", entries),
        ))
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.is_empty() {
        eprintln!("usage: wasm-report <label>=<path.wasm> [<label>=<path.wasm> ...]");
        return ExitCode::from(2);
    }

    let mut artifacts = Vec::new();
    for arg in &args {
        let Some((label, path)) = arg.split_once('=') else {
            eprintln!("expected <label>=<path.wasm>, got {arg:?}");
            return ExitCode::from(2);
        };
        match report(label, path) {
            Ok(value) => artifacts.push(value),
            Err(e) => {
                eprintln!("error: {e}");
                return ExitCode::FAILURE;
            }
        }
    }

    print!(
        "{}",
        Value::object().with("artifacts", artifacts).to_pretty()
    );
    ExitCode::SUCCESS
}
