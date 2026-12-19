//! Static estimate of shadow-stack usage for every exported entry point.
//!
//! Rust on `wasm32v1-none` keeps locals that do not fit in WASM locals on a
//! "shadow stack" in linear memory, addressed through `__stack_pointer`. Each
//! function lowers the pointer by a fixed amount in its prologue. Adding those
//! frame sizes along the deepest path of the call graph gives an upper bound
//! on how much of the reserved region a call can touch, with the caveats that
//! [`Estimate::is_bounded`] and the report spell out.
//!
//! Host functions run natively and never touch the contract's shadow stack, so
//! imported functions count as zero-sized frames.

use std::collections::{BTreeMap, BTreeSet};

use crate::wasm::{Export, FunctionFacts, Module, Result, WasmError};

#[derive(Clone, Debug)]
pub struct EntryEstimate {
    pub name: String,
    pub bytes: u64,
    /// Functions on the deepest path, outermost first.
    pub path: Vec<String>,
    /// False when the path reaches recursion, a dynamically sized frame or an
    /// indirect call whose targets could not be resolved.
    pub bounded: bool,
}

#[derive(Clone, Debug)]
pub struct Estimate {
    pub stack_pointer_global: u32,
    pub stack_pointer_init: i64,
    pub defined_functions: u32,
    pub functions_with_frames: u32,
    pub entries: Vec<EntryEstimate>,
    pub largest_frames: Vec<(String, u32)>,
    pub dynamic_frames: Vec<String>,
    pub recursive_functions: Vec<String>,
    pub indirect_call_functions: u32,
    pub indirect_targets_resolved: bool,
    /// Functions containing `memory.grow`; zero means the initial pages are
    /// all the linear memory the contract will ever have.
    pub memory_grow_functions: u32,
}

impl Estimate {
    /// Deepest entry point, if the module exports any function.
    pub fn deepest(&self) -> Option<&EntryEstimate> {
        self.entries.iter().max_by_key(|e| e.bytes)
    }

    pub fn max_bytes(&self) -> u64 {
        self.deepest().map_or(0, |e| e.bytes)
    }

    pub fn is_bounded(&self) -> bool {
        self.entries.iter().all(|e| e.bounded)
    }
}

struct Graph<'m, 'a> {
    module: &'m Module<'a>,
    facts: Vec<FunctionFacts>,
    imported: u32,
    memo: BTreeMap<u32, (u64, Option<u32>)>,
    on_path: BTreeSet<u32>,
    recursive: BTreeSet<u32>,
}

impl Graph<'_, '_> {
    fn facts(&self, func: u32) -> Option<&FunctionFacts> {
        func.checked_sub(self.imported)
            .and_then(|i| self.facts.get(i as usize))
    }

    fn callees(&self, func: u32) -> BTreeSet<u32> {
        let Some(facts) = self.facts(func) else {
            return BTreeSet::new();
        };
        let mut out = facts.direct_calls.clone();
        for type_index in &facts.indirect_call_types {
            let wanted = self.module.types.get(*type_index as usize);
            out.extend(
                self.module
                    .table_funcs
                    .iter()
                    .copied()
                    .filter(|f| self.module.func_type(*f) == wanted),
            );
        }
        out
    }

    /// Worst-case bytes from entering `func` to the deepest leaf below it.
    fn worst(&mut self, func: u32) -> u64 {
        let Some(frame) = self.facts(func).map(|f| u64::from(f.frame_bytes)) else {
            return 0; // host import
        };
        if let Some((bytes, _)) = self.memo.get(&func) {
            return *bytes;
        }
        if !self.on_path.insert(func) {
            // Back edge: count the cycle once and remember it is unbounded.
            self.recursive.insert(func);
            return 0;
        }

        let mut deepest = 0;
        let mut next = None;
        for callee in self.callees(func) {
            let bytes = self.worst(callee);
            // Host imports cost nothing, so only defined functions extend the path.
            if self.facts(callee).is_some() && (next.is_none() || bytes > deepest) {
                deepest = bytes;
                next = Some(callee);
            }
        }

        self.on_path.remove(&func);
        let total = frame + deepest;
        self.memo.insert(func, (total, next));
        total
    }

    fn path(&self, root: u32) -> Vec<u32> {
        let mut path = vec![root];
        let mut seen = BTreeSet::from([root]);
        let mut cursor = root;
        while let Some((_, Some(next))) = self.memo.get(&cursor) {
            if !seen.insert(*next) {
                break;
            }
            path.push(*next);
            cursor = *next;
        }
        path
    }

    fn reachable(&self, root: u32) -> BTreeSet<u32> {
        let mut seen = BTreeSet::new();
        let mut todo = vec![root];
        while let Some(func) = todo.pop() {
            if seen.insert(func) {
                todo.extend(self.callees(func));
            }
        }
        seen
    }
}

/// Build the estimate for every exported function of `module`.
pub fn estimate(module: &Module<'_>) -> Result<Estimate> {
    let (sp_global, sp_init) = module
        .stack_pointer_global()
        .ok_or_else(|| WasmError("no mutable i32 global that looks like __stack_pointer".into()))?;
    let facts = module.function_facts(sp_global)?;
    let imported = module.imported_func_count();

    let mut graph = Graph {
        module,
        facts,
        imported,
        memo: BTreeMap::new(),
        on_path: BTreeSet::new(),
        recursive: BTreeSet::new(),
    };

    let roots: Vec<(String, u32)> = module
        .exports
        .iter()
        .filter(|e| e.kind == Export::FUNC)
        .map(|e| (e.name.clone(), e.index))
        .collect();

    // Walk every root first so recursion discovered from one entry point is
    // known before deciding whether another is bounded.
    for (_, func) in &roots {
        graph.worst(*func);
    }

    let unresolved_indirect = !module.table_funcs_complete;
    let mut entries: Vec<EntryEstimate> = roots
        .iter()
        .map(|(name, func)| {
            let bounded = graph.reachable(*func).iter().all(|f| {
                graph.facts(*f).is_none_or(|facts| {
                    !facts.dynamic_frame
                        && !graph.recursive.contains(f)
                        && (facts.indirect_call_types.is_empty() || !unresolved_indirect)
                })
            });
            EntryEstimate {
                name: name.clone(),
                bytes: graph.worst(*func),
                path: graph
                    .path(*func)
                    .into_iter()
                    .map(|f| module.func_label(f))
                    .collect(),
                bounded,
            }
        })
        .collect();
    entries.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.name.cmp(&b.name)));

    let mut largest_frames: Vec<(String, u32)> = graph
        .facts
        .iter()
        .enumerate()
        .filter(|(_, f)| f.frame_bytes > 0)
        .map(|(i, f)| (module.func_label(imported + i as u32), f.frame_bytes))
        .collect();
    largest_frames.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let functions_with_frames = largest_frames.len() as u32;
    largest_frames.truncate(5);

    let label_all = |set: Vec<u32>| set.into_iter().map(|f| module.func_label(f)).collect();
    let dynamic = (0..graph.facts.len() as u32)
        .filter(|i| graph.facts[*i as usize].dynamic_frame)
        .map(|i| imported + i)
        .collect();

    Ok(Estimate {
        stack_pointer_global: sp_global,
        stack_pointer_init: sp_init,
        defined_functions: graph.facts.len() as u32,
        functions_with_frames,
        entries,
        largest_frames,
        dynamic_frames: label_all(dynamic),
        recursive_functions: label_all(graph.recursive.iter().copied().collect()),
        indirect_call_functions: graph
            .facts
            .iter()
            .filter(|f| !f.indirect_call_types.is_empty())
            .count() as u32,
        indirect_targets_resolved: module.table_funcs_complete,
        memory_grow_functions: graph.facts.iter().filter(|f| f.grows_memory).count() as u32,
    })
}
