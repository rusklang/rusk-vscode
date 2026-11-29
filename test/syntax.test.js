"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");
const oniguruma = require("vscode-oniguruma");
const { INITIAL, Registry, parseRawGrammar } = require("vscode-textmate");

test("the TextMate grammar recognizes Rusk gamma.4 tokens with the VS Code grammar engine", async () => {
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
