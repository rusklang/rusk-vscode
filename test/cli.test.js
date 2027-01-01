"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { checkSourceFile, formattingChange, parseDiagnostics } = require("../src/cli");

test("diagnostics use the default output format across Rusk 0.3", async t => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "rusk-cli-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  // Node runs the subcommand as a script so we can inspect the CLI arguments.
  await fs.writeFile(path.join(cwd, "transpile"), `
    const args = process.argv.slice(2);
    require("node:fs").writeFileSync(args[1], "opaque output");
    require("node:fs").writeFileSync("args.json", JSON.stringify(args));
  `);
  const result = await checkSourceFile(process.execPath, "-main.rusk", { cwd });
  assert.equal(result.code, 0, result.stderr);
  const args = JSON.parse(await fs.readFile(path.join(cwd, "args.json"), "utf8"));
  assert.deepEqual(args, ["-o", args[1], "--", "-main.rusk"]);
  await assert.rejects(fs.access(args[1]), { code: "ENOENT" });
});

test("diagnostic positions support included paths, spaces, and Windows drive letters", () => {
  const stderr = [
    "C:\\Rusk project\\included.rusk:14:8: undefined variable 'misspelled'",
    "while instantiating 'example<Int>' at main.rusk:2:1",
    "error[parol_runtime::parser::syntax_error]: Syntax error",
    "  ┌─ /tmp/Rusk project/main.rusk:2:11",
    "  = Expecting Identifier",
    "/tmp/Rusk project/main.rusk: syntax error",
  ].join("\r\n");
  assert.deepEqual(parseDiagnostics(stderr), [
    { file: "C:\\Rusk project\\included.rusk", line: 14, column: 8, message: "undefined variable 'misspelled'" },
    { file: "/tmp/Rusk project/main.rusk", line: 2, column: 11, message: "Syntax error" },
  ]);
});

test("formatting preserves the editor EOL and leaves unchanged lines outside the edit", () => {
  const before = "// 🍞\r\nlet n=1;\r\nwt n;\r\n";
  const result = formattingChange(before, "// 🍞\nlet n = 1;\nwt n;\n", "\r\n");
  assert.equal(result.start, "// 🍞\r\n".length);
  assert.equal(result.text, "let n = 1;\r\n");
  assert.equal(before.slice(result.end), "wt n;\r\n");
  assert.equal(formattingChange("wt 1;\r\n", "wt 1;\n", "\r\n"), undefined);
  assert.deepEqual(formattingChange("wt 1;", "wt 1;\n", "\n"), { start: 0, end: 5, text: "wt 1;\n" });
});

test("trait notes stay with the corresponding requirement, including virtual sources", () => {
  const reports = parseDiagnostics([
    "main.rusk:2:8: operator 'write' requires 'T: Writable'",
    "<stdlib/core/output.rusk>:3:7: no matching implementation of this trait",
    "main.rusk:2:8: operator 'write' requires 'T: WritableMut'",
    "<stdlib/core/output.rusk>:9:7: no matching implementation of this trait",
    "main.rusk:4:2: overlapping implementations of trait 'A'",
    "other file.rusk:1:3: conflicting implementation here",
  ].join("\n"));
  assert.equal(reports.length, 3);
  assert.deepEqual(reports.map(r => r.related[0].line), [3, 9, 1]);
  assert.equal(reports[2].related[0].file, "other file.rusk");
});

test("specialization frames follow their primary across files and compiler versions", () => {
  const cause = "expected Bool, got Int";
  const call = "C:\\Rusk project\\helper.rusk:1:20: ";
  const virtual = "<stdlib/algorithms/sequence.rusk>:15:13: ";
  for (const first of [[virtual + cause], [call + cause, virtual + "required here"]]) {
    const reports = parseDiagnostics([
      ...first,
      call + "while instantiating 'any'",
      "main.rusk:3:1: while instantiating 'wrap'",
      "main.rusk:4:35: generic function 'add' expects T, got T::Output",
      "main.rusk:4:10: associated type declared by this bound",
    ].join("\n"));
    assert.equal(reports.length, 2);
    assert.equal(reports[0].file, "C:\\Rusk project\\helper.rusk");
    assert.equal(reports[0].column, 20);
    assert.equal(reports[0].message, cause);
    assert.deepEqual(reports[0].related.map(r => r.message), [
      "required here", "while instantiating 'any'", "while instantiating 'wrap'",
    ]);
    assert.equal(reports[1].related[0].column, 10);
  }
});
