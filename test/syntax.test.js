"use strict";

const { promisify } = require("node:util");
const execFile = promisify(require("node:child_process").execFile);
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");
const oniguruma = require("vscode-oniguruma");
const { INITIAL, Registry, parseRawGrammar } = require("vscode-textmate");

test("the TextMate grammar recognizes Rusk tokens with the VS Code grammar engine", async () => {
  const wasm = await fs.readFile(require.resolve("vscode-oniguruma/release/onig.wasm"));
  await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
  const filename = path.join(__dirname, "../syntaxes/rusk.tmLanguage.json");
  const registry = new Registry({
    onigLib: Promise.resolve({
      createOnigScanner: patterns => new oniguruma.OnigScanner(patterns),
      createOnigString: text => new oniguruma.OnigString(text),
    }),
    loadGrammar: async name => name === "source.rusk" ? parseRawGrammar(await fs.readFile(filename, "utf8"), filename) : null,
  });
  const grammar = await registry.loadGrammar("source.rusk");
  function token(line, word, scope) {
    const offset = line.indexOf(word);
    assert.ok(offset >= 0, word);
    const result = grammar.tokenizeLine(line, INITIAL).tokens.find(t => t.startIndex <= offset && offset < t.endIndex);
    assert.ok(result.scopes.includes(scope), word + ": " + result.scopes.join(", "));
  }

  token("#interactive", "#interactive", "keyword.control.directive.rusk");
  token("fn bump(ref n: Int) { n += 1; }", "ref", "storage.modifier.rusk");
  token("let v: Option<Int> = Some(1);", "Some", "constant.language.rusk");
  token("let m = value ?? 0;", "??", "keyword.operator.rusk");
  token("let m = value?!;", "?!", "keyword.operator.rusk");
  token("let tree: LazyFoldableArray;", "LazyFoldableArray", "support.type.rusk");
  token("trait Width { const N: Int; }", "Width", "entity.name.type.trait.rusk");
  token("impl Width for Row {}", "impl", "keyword.declaration.rusk");
  token("const N: Int = 3;", "N", "entity.name.constant.rusk");
  token("fn f<T>() where T: Copy {}", "where", "keyword.declaration.rusk");
  token("fn f(ref self) {}", "self", "variable.language.self.rusk");
  token("Self::Item", "Self", "storage.type.self.rusk");
  token("Self::Item", "Item", "entity.name.type.rusk");
  token("[Int; R::N]", "N", "variable.other.constant.rusk");
  token("Measure::value(x)", "value", "entity.name.function.rusk");
  token("#[derive(Ord, Hash)]", "derive", "entity.name.function.attribute.rusk");
  token("#[derive(Ord, Hash)]", "Hash", "support.type.trait.rusk");
  token('// #[derive(Eq)]', "derive", "comment.line.double-slash.rusk");
  token('wt "trait T ..= impl";', "..=", "string.quoted.double.rusk");
  for (const op of ["..", "..="]) {
    const range = grammar.tokenizeLine("1" + op + "3", INITIAL).tokens.find(t => t.startIndex === 1);
    assert.equal(range.endIndex, 1 + op.length);
    assert.ok(range.scopes.includes("keyword.operator.rusk"));
  }
  token("let uf = UnionFind(5);", "UnionFind", "support.type.rusk");
  token("//! ref", "ref", "comment.line.documentation.rusk");
  token('wt "#interactive";', "#interactive", "string.quoted.double.rusk");
  for (const name of ["extern", "symbol", "readonly", "fixed", "rebindable", "mutable",
                      "noescape", "escape", "reference", "Tuple", "Assign", "SegTree", "SumSegTree",
                      "LazySegTree", "ArrayIter", "PersistentSegTree", "PersistentSegTreeNode"]) {
    assert.deepEqual(grammar.tokenizeLine(name, INITIAL).tokens[0].scopes, ["source.rusk"]);
  }
  // The CLI exports its type inventory, so CI detects missing standard types.
  if (process.env.RUSK_TEST_EXECUTABLE) {
    const { stdout } = await execFile(process.env.RUSK_TEST_EXECUTABLE, ["doc", "--json"], {
      maxBuffer: 16 * 1024 * 1024,
    });
    const api = JSON.parse(stdout);
    const types = api.entries.filter(e => !e.internal &&
      ["builtin type", "struct", "enum", "type alias"].includes(e.kind));
    const traits = api.entries.filter(e => !e.internal && e.kind === "trait");
    assert.ok(types.length && traits.length);
    for (const trait of traits) token(trait.name, trait.name, "support.type.trait.rusk");
    for (const type of types) token(type.name, type.name, "support.type.rusk");
  }

  const loop = "outer: for let Some(n) in items if n > 0 { mask |= n; }";
  token(loop, "outer", "entity.name.label.rusk");
  token(loop, "for", "keyword.control.rusk");
  token(loop, "let", "keyword.declaration.rusk");
  token(loop, "|=", "keyword.operator.rusk");
  token("rrep i, 2, 8, 2 {}", "rrep", "keyword.control.rusk");
  token("type Mint = ModInt<998244353>;", "Mint", "entity.name.type.rusk");
  token("wt 1..3;", "..", "keyword.operator.rusk");
  token("wt 1.5e-2, 8i128;", "1.5e-2", "constant.numeric.rusk");
  token('wt "quoted // text";', "//", "string.quoted.double.rusk");
  token("/// for let", "let", "comment.line.documentation.rusk");
});
