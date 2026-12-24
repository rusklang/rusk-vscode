"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const filename = require.resolve("../syntaxes/rusk.tmLanguage.json");
const grammar = require(filename);
const { entries } = JSON.parse(execFileSync(process.env.RUSK_TEST_EXECUTABLE || "rusk", ["doc", "--json"], {
  maxBuffer: 16 * 1024 * 1024,
}));

for (const [scope, kinds] of [
  ["support.type.rusk", ["builtin type", "struct", "enum", "type alias"]],
  ["support.type.trait.rusk", ["trait"]],
]) {
  const names = [...new Set(entries.filter(e => !e.internal && kinds.includes(e.kind)).map(e => e.name))].sort();
  if (!names.length || names.some(name => !/^[A-Za-z_]\w*$/.test(name))) {
    throw new Error("Unexpected Rusk API inventory for " + scope);
  }
  const pattern = grammar.repository.keywords.patterns.find(p => p.name === scope);
  pattern.match = "\\b(?:" + names.join("|") + ")\\b";
}
fs.writeFileSync(filename, JSON.stringify(grammar, null, 2) + "\n");
