"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { formattingChange, parseDiagnostics } = require("../src/cli");

test("diagnostic positions support included paths, spaces, and Windows drive letters", () => {
  const stderr = [
    "C:\\Rusk project\\included.rusk:14:8: unknown variable or function 'misspelled'",
    "while instantiating 'example<Int>' at main.rusk:2:1",
    "error[parol_runtime::parser::syntax_error]: Syntax error",
    "  ┌─ /tmp/Rusk project/main.rusk:2:11",
    "  = Expecting Identifier",
    "/tmp/Rusk project/main.rusk: syntax error",
  ].join("\r\n");
  assert.deepEqual(parseDiagnostics(stderr), [
    { file: "C:\\Rusk project\\included.rusk", line: 14, column: 8, message: "unknown variable or function 'misspelled'" },
    { file: "/tmp/Rusk project/main.rusk", line: 2, column: 11, message: "Syntax error" },
  ]);
});

test("formatting preserves the editor EOL and leaves unchanged lines outside the edit", () => {
  const before = "// 🍞\r\nlet n:=1;\r\nwt n;\r\n";
  const result = formattingChange(before, "// 🍞\nlet n := 1;\nwt n;\n", "\r\n");
  assert.equal(result.start, "// 🍞\r\n".length);
  assert.equal(result.text, "let n := 1;\r\n");
  assert.equal(before.slice(result.end), "wt n;\r\n");
  assert.equal(formattingChange("wt 1;\r\n", "wt 1;\n", "\r\n"), undefined);
  assert.deepEqual(formattingChange("wt 1;", "wt 1;\n", "\n"), { start: 0, end: 5, text: "wt 1;\n" });
});
