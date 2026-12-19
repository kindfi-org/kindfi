//! A deliberately small WASM binary reader.
//!
//! It only understands what the benchmark needs: memory limits, globals,
//! exports, element and data segments, and enough of the code section to see
//! how each function moves the shadow-stack pointer and whom it calls. It
//! accepts the MVP instruction set plus the sign-extension, saturating
//! truncation and bulk-memory opcodes, which covers anything a Soroban host
//! will agree to run.

use std::collections::BTreeSet;
use std::fmt;

/// Size of one WASM linear-memory page.
pub const PAGE_BYTES: u64 = 65_536;

#[derive(Debug)]
pub struct WasmError(pub(crate) String);

impl fmt::Display for WasmError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for WasmError {}

pub type Result<T> = std::result::Result<T, WasmError>;

fn err<T>(msg: impl Into<String>) -> Result<T> {
    Err(WasmError(msg.into()))
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FuncType {
    pub params: Vec<u8>,
    pub results: Vec<u8>,
}

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub min: u32,
    pub max: Option<u32>,
}

#[derive(Clone, Debug)]
pub struct Global {
    pub mutable: bool,
    pub is_i32: bool,
    /// Value of the initialiser when it is a plain `i32.const`/`i64.const`.
    pub init: Option<i64>,
}

#[derive(Clone, Debug)]
pub struct Export {
    pub name: String,
    pub kind: u8,
    pub index: u32,
}

impl Export {
    pub const FUNC: u8 = 0;
    pub const GLOBAL: u8 = 3;
}

#[derive(Clone, Debug)]
pub struct DataSegment {
    /// Absolute offset for active segments with a constant offset.
    pub offset: Option<u32>,
    pub len: u32,
}

/// What a single function body does with the shadow stack and the call graph.
#[derive(Clone, Debug, Default)]
pub struct FunctionFacts {
    /// Sum of every constant `__stack_pointer` decrement found in the body.
    pub frame_bytes: u32,
    /// Number of distinct decrement sites (normally 0 or 1).
    pub frame_sites: u32,
    /// The body writes `__stack_pointer` but no constant decrement was found,
    /// e.g. a dynamically sized allocation.
    pub dynamic_frame: bool,
    /// The body contains `memory.grow`, i.e. linear memory can outgrow its
    /// initial size (normally only when a heap allocator is linked in).
    pub grows_memory: bool,
    pub direct_calls: BTreeSet<u32>,
    /// Type indices used by `call_indirect` sites.
    pub indirect_call_types: BTreeSet<u32>,
}

#[derive(Debug, Default)]
pub struct Module<'a> {
    pub types: Vec<FuncType>,
    /// `(module, field, type index)` for each imported function.
    pub func_imports: Vec<(String, String, u32)>,
    pub imported_globals: u32,
    pub func_type_indices: Vec<u32>,
    pub memory: Option<Limits>,
    pub globals: Vec<Global>,
    pub exports: Vec<Export>,
    /// Function indices placed in a table by element segments.
    pub table_funcs: BTreeSet<u32>,
    /// False when an element segment could not be resolved to function indices.
    pub table_funcs_complete: bool,
    pub data: Vec<DataSegment>,
    bodies: Vec<&'a [u8]>,
}

struct Reader<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, pos: 0 }
    }

    fn is_empty(&self) -> bool {
        self.pos >= self.bytes.len()
    }

    fn byte(&mut self) -> Result<u8> {
        let b = *self
            .bytes
            .get(self.pos)
            .ok_or_else(|| WasmError(format!("unexpected end of input at byte {}", self.pos)))?;
        self.pos += 1;
        Ok(b)
    }

    fn take(&mut self, len: usize) -> Result<&'a [u8]> {
        let end = self
            .pos
            .checked_add(len)
            .filter(|end| *end <= self.bytes.len())
            .ok_or_else(|| WasmError(format!("slice of {len} bytes overruns input")))?;
        let slice = &self.bytes[self.pos..end];
        self.pos = end;
        Ok(slice)
    }

    fn u32(&mut self) -> Result<u32> {
        let mut result: u64 = 0;
        for shift in (0..35).step_by(7) {
            let b = self.byte()?;
            result |= u64::from(b & 0x7f) << shift;
            if b & 0x80 == 0 {
                return u32::try_from(result).or_else(|_| err("u32 LEB128 out of range"));
            }
        }
        err("u32 LEB128 longer than 5 bytes")
    }

    /// Signed LEB128 of up to `bits` bits, sign-extended to i64.
    fn signed(&mut self, bits: u32) -> Result<i64> {
        let mut result: i64 = 0;
        let mut shift = 0;
        loop {
            let b = self.byte()?;
            if shift < 64 {
                result |= i64::from(b & 0x7f) << shift;
            }
            shift += 7;
            if b & 0x80 == 0 {
                if shift < 64 && b & 0x40 != 0 {
                    result |= -1i64 << shift;
                }
                return Ok(result);
            }
            if shift >= bits {
                return err(format!("signed LEB128 longer than {bits} bits"));
            }
        }
    }

    fn name(&mut self) -> Result<String> {
        let len = self.u32()? as usize;
        let raw = self.take(len)?;
        String::from_utf8(raw.to_vec()).or_else(|_| err("name is not valid UTF-8"))
    }

    fn limits(&mut self) -> Result<Limits> {
        match self.byte()? {
            0x00 => Ok(Limits {
                min: self.u32()?,
                max: None,
            }),
            0x01 => Ok(Limits {
                min: self.u32()?,
                max: Some(self.u32()?),
            }),
            flag => err(format!("unsupported limits flag {flag:#x}")),
        }
    }
}

/// Result of evaluating a constant initialiser expression.
enum ConstExpr {
    Int(i64),
    RefFunc(u32),
    Other,
}

fn const_expr(r: &mut Reader<'_>) -> Result<ConstExpr> {
    let mut value = ConstExpr::Other;
    loop {
        match r.byte()? {
            0x0b => return Ok(value),
            0x41 => value = ConstExpr::Int(r.signed(32)?),
            0x42 => value = ConstExpr::Int(r.signed(64)?),
            0x43 => {
                r.take(4)?;
                value = ConstExpr::Other;
            }
            0x44 => {
                r.take(8)?;
                value = ConstExpr::Other;
            }
            0x23 => {
                r.u32()?;
                value = ConstExpr::Other;
            }
            0xd0 => {
                r.byte()?;
                value = ConstExpr::Other;
            }
            0xd2 => value = ConstExpr::RefFunc(r.u32()?),
            op => return err(format!("unsupported opcode {op:#x} in constant expression")),
        }
    }
}

impl<'a> Module<'a> {
    pub fn parse(bytes: &'a [u8]) -> Result<Self> {
        let mut r = Reader::new(bytes);
        if r.take(4)? != b"\0asm" {
            return err("missing WASM magic header");
        }
        if r.take(4)? != [1, 0, 0, 0] {
            return err("unsupported WASM binary version");
        }

        let mut module = Module {
            table_funcs_complete: true,
            ..Module::default()
        };
        while !r.is_empty() {
            let id = r.byte()?;
            let len = r.u32()? as usize;
            let mut section = Reader::new(r.take(len)?);
            match id {
                1 => module.read_types(&mut section)?,
                2 => module.read_imports(&mut section)?,
                3 => {
                    for _ in 0..section.u32()? {
                        module.func_type_indices.push(section.u32()?);
                    }
                }
                5 => {
                    if section.u32()? > 0 {
                        module.memory = Some(section.limits()?);
                    }
                }
                6 => module.read_globals(&mut section)?,
                7 => {
                    for _ in 0..section.u32()? {
                        let name = section.name()?;
                        let kind = section.byte()?;
                        let index = section.u32()?;
                        module.exports.push(Export { name, kind, index });
                    }
                }
                9 => module.read_elements(&mut section)?,
                10 => {
                    for _ in 0..section.u32()? {
                        let size = section.u32()? as usize;
                        module.bodies.push(section.take(size)?);
                    }
                }
                11 => module.read_data(&mut section)?,
                // Custom, table, start and data-count sections carry nothing we use.
                _ => {}
            }
        }

        if module.bodies.len() != module.func_type_indices.len() {
            return err("function and code section lengths disagree");
        }
        Ok(module)
    }

    fn read_types(&mut self, r: &mut Reader<'_>) -> Result<()> {
        for _ in 0..r.u32()? {
            if r.byte()? != 0x60 {
                return err("expected a function type (0x60)");
            }
            let params = (0..r.u32()?).map(|_| r.byte()).collect::<Result<_>>()?;
            let results = (0..r.u32()?).map(|_| r.byte()).collect::<Result<_>>()?;
            self.types.push(FuncType { params, results });
        }
        Ok(())
    }

    fn read_imports(&mut self, r: &mut Reader<'_>) -> Result<()> {
        for _ in 0..r.u32()? {
            let module = r.name()?;
            let field = r.name()?;
            match r.byte()? {
                0x00 => self.func_imports.push((module, field, r.u32()?)),
                0x01 => {
                    r.byte()?;
                    r.limits()?;
                }
                0x02 => self.memory = Some(r.limits()?),
                0x03 => {
                    r.byte()?;
                    r.byte()?;
                    self.imported_globals += 1;
                }
                kind => return err(format!("unknown import kind {kind:#x}")),
            }
        }
        Ok(())
    }

    fn read_globals(&mut self, r: &mut Reader<'_>) -> Result<()> {
        for _ in 0..r.u32()? {
            let valtype = r.byte()?;
            let mutable = r.byte()? == 0x01;
            let init = match const_expr(r)? {
                ConstExpr::Int(v) => Some(v),
                _ => None,
            };
            self.globals.push(Global {
                mutable,
                is_i32: valtype == 0x7f,
                init,
            });
        }
        Ok(())
    }

    fn read_elements(&mut self, r: &mut Reader<'_>) -> Result<()> {
        for _ in 0..r.u32()? {
            let flags = r.u32()?;
            match flags {
                0..=3 => {
                    if flags == 2 {
                        r.u32()?;
                    }
                    if flags == 0 || flags == 2 {
                        const_expr(r)?;
                    }
                    if flags != 0 {
                        r.byte()?; // elemkind
                    }
                    for _ in 0..r.u32()? {
                        self.table_funcs.insert(r.u32()?);
                    }
                }
                4..=7 => {
                    if flags == 6 {
                        r.u32()?;
                    }
                    if flags == 4 || flags == 6 {
                        const_expr(r)?;
                    }
                    if flags != 4 {
                        r.byte()?; // reftype
                    }
                    for _ in 0..r.u32()? {
                        match const_expr(r)? {
                            ConstExpr::RefFunc(idx) => {
                                self.table_funcs.insert(idx);
                            }
                            _ => self.table_funcs_complete = false,
                        }
                    }
                }
                _ => return err(format!("unknown element segment flags {flags}")),
            }
        }
        Ok(())
    }

    fn read_data(&mut self, r: &mut Reader<'_>) -> Result<()> {
        for _ in 0..r.u32()? {
            let offset = match r.u32()? {
                0 => const_offset(r)?,
                1 => None,
                2 => {
                    r.u32()?;
                    const_offset(r)?
                }
                flags => return err(format!("unknown data segment flags {flags}")),
            };
            let len = r.u32()?;
            r.take(len as usize)?;
            self.data.push(DataSegment { offset, len });
        }
        Ok(())
    }

    pub fn imported_func_count(&self) -> u32 {
        self.func_imports.len() as u32
    }

    pub fn total_func_count(&self) -> u32 {
        self.imported_func_count() + self.bodies.len() as u32
    }

    /// Signature of any function in the combined (imports first) index space.
    pub fn func_type(&self, func_index: u32) -> Option<&FuncType> {
        let imported = self.imported_func_count();
        let type_index = if func_index < imported {
            self.func_imports[func_index as usize].2
        } else {
            *self
                .func_type_indices
                .get((func_index - imported) as usize)?
        };
        self.types.get(type_index as usize)
    }

    /// Value of an exported integer global such as `__data_end`.
    pub fn exported_global(&self, name: &str) -> Option<i64> {
        let export = self
            .exports
            .iter()
            .find(|e| e.kind == Export::GLOBAL && e.name == name)?;
        let local = export.index.checked_sub(self.imported_globals)?;
        self.globals.get(local as usize)?.init
    }

    /// Index (in the global index space) of the shadow-stack pointer.
    ///
    /// LLVM emits `__stack_pointer` as the first mutable i32 global and the
    /// symbol name is stripped from release builds, so that is what we look
    /// for.
    pub fn stack_pointer_global(&self) -> Option<(u32, i64)> {
        self.globals.iter().enumerate().find_map(|(i, g)| {
            (g.mutable && g.is_i32)
                .then_some(g.init)
                .flatten()
                .map(|init| (self.imported_globals + i as u32, init))
        })
    }

    /// Readable label for a function index: export name, import name or index.
    pub fn func_label(&self, func_index: u32) -> String {
        if let Some((module, field, _)) = self.func_imports.get(func_index as usize) {
            return format!("host:{module}.{field}");
        }
        self.exports
            .iter()
            .find(|e| e.kind == Export::FUNC && e.index == func_index)
            .map(|e| e.name.clone())
            .unwrap_or_else(|| format!("func[{func_index}]"))
    }

    /// Decode every defined function body. The returned vector is indexed by
    /// `func_index - imported_func_count()`.
    pub fn function_facts(&self, stack_pointer: u32) -> Result<Vec<FunctionFacts>> {
        self.bodies
            .iter()
            .enumerate()
            .map(|(i, body)| {
                analyse_body(body, stack_pointer).map_err(|e| {
                    WasmError(format!(
                        "func[{}]: {e}",
                        self.imported_func_count() + i as u32
                    ))
                })
            })
            .collect()
    }
}

fn const_offset(r: &mut Reader<'_>) -> Result<Option<u32>> {
    Ok(match const_expr(r)? {
        ConstExpr::Int(v) => u32::try_from(v).ok(),
        _ => None,
    })
}

/// The last instructions seen, just enough to recognise a prologue such as
/// `global.get $sp; i32.const 48; i32.sub`.
#[derive(Clone, Copy, PartialEq)]
enum Recent {
    GlobalGet(u32),
    I32Const(i32),
    Other,
}

fn analyse_body(body: &[u8], sp: u32) -> Result<FunctionFacts> {
    let mut r = Reader::new(body);
    for _ in 0..r.u32()? {
        r.u32()?; // count
        r.byte()?; // valtype
    }

    let mut facts = FunctionFacts::default();
    let mut writes_sp = false;
    let mut recent = [Recent::Other; 2];

    while !r.is_empty() {
        let op = r.byte()?;
        let mut seen = Recent::Other;
        match op {
            // Control instructions.
            0x02..=0x04 => {
                let b = r.byte()?;
                if b != 0x40 && !matches!(b, 0x6f | 0x70 | 0x7b..=0x7f) {
                    // Multi-value block type index (s33), first byte already read.
                    r.pos -= 1;
                    r.signed(33)?;
                }
            }
            0x0c | 0x0d => {
                r.u32()?;
            }
            0x0e => {
                for _ in 0..=r.u32()? {
                    r.u32()?;
                }
            }
            0x10 => {
                facts.direct_calls.insert(r.u32()?);
            }
            0x11 => {
                facts.indirect_call_types.insert(r.u32()?);
                r.u32()?; // table index
            }
            0x1c => {
                for _ in 0..r.u32()? {
                    r.byte()?;
                }
            }
            0x20..=0x22 | 0x25 | 0x26 => {
                r.u32()?;
            }
            0x23 => seen = Recent::GlobalGet(r.u32()?),
            0x24 => {
                if r.u32()? == sp {
                    writes_sp = true;
                }
            }
            // Loads and stores carry a memarg.
            0x28..=0x3e => {
                r.u32()?;
                r.u32()?;
            }
            0x3f | 0x40 => {
                r.u32()?;
                facts.grows_memory |= op == 0x40;
            }
            0x41 => seen = Recent::I32Const(r.signed(32)? as i32),
            0x42 => {
                r.signed(64)?;
            }
            0x43 => {
                r.take(4)?;
            }
            0x44 => {
                r.take(8)?;
            }
            0x6a | 0x6b => {
                if recent[0] == Recent::GlobalGet(sp) {
                    if let Recent::I32Const(k) = recent[1] {
                        // i32.sub with a positive constant, or i32.add with a
                        // negative one, both move the stack pointer down.
                        let decrement = if op == 0x6b {
                            i64::from(k)
                        } else {
                            -i64::from(k)
                        };
                        if decrement > 0 {
                            facts.frame_bytes = facts.frame_bytes.saturating_add(decrement as u32);
                            facts.frame_sites += 1;
                        }
                    }
                }
            }
            0xd0 => {
                r.byte()?;
            }
            0xd2 => {
                r.u32()?;
            }
            0xfc => match r.u32()? {
                0..=7 => {}
                8 => {
                    r.u32()?;
                    r.byte()?;
                }
                9 | 13 | 15..=17 => {
                    r.u32()?;
                }
                10 => {
                    r.byte()?;
                    r.byte()?;
                }
                11 => {
                    r.byte()?;
                }
                12 | 14 => {
                    r.u32()?;
                    r.u32()?;
                }
                sub => return err(format!("unsupported 0xfc sub-opcode {sub}")),
            },
            // Everything else in these ranges has no immediates.
            0x00 | 0x01 | 0x05 | 0x0b | 0x0f | 0x1a | 0x1b | 0x45..=0xc4 | 0xd1 => {}
            other => return err(format!("unsupported opcode {other:#x}")),
        }
        recent = [recent[1], seen];
    }

    facts.dynamic_frame = writes_sp && facts.frame_sites == 0;
    Ok(facts)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Hand-assembled module: one mutable i32 global (the stack pointer at
    /// 1024), one exported function with a 32-byte frame that calls a second
    /// function with a 16-byte frame written as `i32.add -16`.
    fn tiny_module() -> Vec<u8> {
        let mut m = b"\0asm\x01\0\0\0".to_vec();
        // type: () -> ()
        m.extend([1, 4, 1, 0x60, 0, 0]);
        // two functions of type 0
        m.extend([3, 3, 2, 0, 0]);
        // memory: min 1 page
        m.extend([5, 3, 1, 0, 1]);
        // global 0: mut i32 = 1024 (0x80 0x08)
        m.extend([6, 7, 1, 0x7f, 1, 0x41, 0x80, 0x08, 0x0b]);
        // export "run" = func 0
        m.extend([7, 7, 1, 3, b'r', b'u', b'n', 0, 0]);
        let f0 = [
            0x00, // no locals
            0x23, 0x00, 0x41, 0x20, 0x6b, 0x24, 0x00, // sp -= 32
            0x10, 0x01, // call 1
            0x0b,
        ];
        let f1 = [
            0x00, 0x23, 0x00, 0x41, 0x70, 0x6a, 0x24, 0x00, // sp += -16
            0x0b,
        ];
        let mut code = vec![2, f0.len() as u8];
        code.extend(f0);
        code.push(f1.len() as u8);
        code.extend(f1);
        m.push(10);
        m.push(code.len() as u8);
        m.extend(code);
        m
    }

    #[test]
    fn reads_layout_and_frames() {
        let bytes = tiny_module();
        let module = Module::parse(&bytes).expect("module parses");
        assert_eq!(module.memory.map(|l| l.min), Some(1));
        assert_eq!(module.stack_pointer_global(), Some((0, 1024)));

        let facts = module.function_facts(0).expect("bodies decode");
        assert_eq!(facts[0].frame_bytes, 32);
        assert!(facts[0].direct_calls.contains(&1));
        assert_eq!(facts[1].frame_bytes, 16);
        assert!(!facts[1].dynamic_frame);
        assert_eq!(module.func_label(0), "run");
        assert_eq!(module.func_label(1), "func[1]");
    }

    #[test]
    fn rejects_truncated_input() {
        let bytes = tiny_module();
        assert!(Module::parse(&bytes[..bytes.len() - 3]).is_err());
        assert!(Module::parse(b"\0asm\x02\0\0\0").is_err());
    }

    #[test]
    fn decodes_signed_leb() {
        assert_eq!(Reader::new(&[0x7f]).signed(32).unwrap(), -1);
        assert_eq!(Reader::new(&[0x80, 0x7f]).signed(32).unwrap(), -128);
        assert_eq!(Reader::new(&[0x3f]).signed(32).unwrap(), 63);
    }
}
