"use strict";

const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { stripVTControlCharacters } = require("node:util");

function runRusk(executable, args, options) {
  return new Promise((resolve, reject) => {
    execFile(executable, args, {
      cwd: options.cwd,
      signal: options.signal,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (error && !Number.isInteger(error.code)) {
        reject(error);
      } else {
        resolve({ code: error?.code ?? 0, stdout, stderr });
      }
    });
  });
}

async function withTemporaryDirectory(run) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "rusk-vscode-"));
  try {
    return await run(directory);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}

async function formatSource(executable, text, options) {
  return withTemporaryDirectory(async directory => {
    const source = path.join(directory, "buffer.rusk");
    await fs.writeFile(source, text, "utf8");
    return runRusk(executable, ["fmt", "--", source], options);
  });
}

async function checkSourceFile(executable, source, options) {
  return withTemporaryDirectory(directory => {
    const output = path.join(directory, "check.ll");
    return runRusk(executable, ["transpile", "--target", "llvm-ir", "-o", output, "--", source], options);
  });
}

function parseDiagnostics(stderr) {
  const diagnostics = [];
  let syntaxMessage = "Syntax error";
  for (const line of stripVTControlCharacters(stderr).split(/\r?\n/)) {
    const syntax = line.match(/^error\[parol_runtime::parser::syntax_error\]:\s*(.+)$/);
    if (syntax) {
      syntaxMessage = syntax[1];
      continue;
    }
    const position = line.match(/^\s*[┌╭]─\s+(.+):(\d+):(\d+)\s*$/);
    const inline = line.match(/^(\S.*?):(\d+):(\d+):\s+(.+)$/);
    const location = position ?? inline;
    if (location) {
      const [, file, row, column, message = syntaxMessage] = location;
      const lineNumber = Number(row);
      const columnNumber = Number(column);
      if (lineNumber > 0 && columnNumber > 0) {
        const report = { file, line: lineNumber, column: columnNumber, message };
        const primary = diagnostics.at(-1);
        // Overload notes point at the argument first, then name the declaration.
        const candidate = message.match(/^candidate at (.+?):([1-9]\d*):([1-9]\d*): (.+)$/);
        const frame = /^while instantiating '/.test(message);
        if (primary && frame && isVirtualSource(primary.file) && !isVirtualSource(file)) {
          // Rusk 0.3.0 can point at a library adapter first. Put the marker
          // on the nearest call and keep the embedded source as a note.
          const { related = [], ...origin } = primary;
          Object.assign(primary, report, {
            message: origin.message,
            related: [{ ...origin, message: "required here" }, ...related, report],
          });
        } else if (primary && candidate) {
          (primary.related ??= []).push({
            file: candidate[1], line: Number(candidate[2]), column: Number(candidate[3]),
            message: "candidate: " + candidate[4],
          });
        } else if (primary && (frame || isVirtualSource(file) ||
          /^(?:required here|associated type declared by this bound|conflicting implementation here|no matching implementation of this trait|associated type '.+' does not match the required binding|candidate ')/.test(message) ||
          /\bdeclared here$/.test(message))) {
          (primary.related ??= []).push(report);
        } else {
          diagnostics.push(report);
        }
      }
    }
  }
  return diagnostics;
}

function isVirtualSource(file) {
  return /^<.*>$/.test(file);
}

// Keep unchanged lines outside the edit so VS Code can retain their markers.
function formattingChange(before, formatted, eol) {
  const after = formatted.replace(/\r?\n/g, eol);
  if (before === after) {
    return undefined;
  }
  const oldLines = before.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const newLines = after.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let first = 0;
  let start = 0;
  while (first < oldLines.length && first < newLines.length && oldLines[first] === newLines[first]) {
    start += oldLines[first].length;
    first++;
  }
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  let end = before.length;
  while (oldEnd > first && newEnd > first && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    end -= oldLines[--oldEnd].length;
    newEnd--;
  }
  return { start, end, text: newLines.slice(first, newEnd).join("") };
}

function errorMessage(error) {
  if (error.code === "ENOENT") {
    return "rusk を起動できません。Rusk を導入するか、設定 rusk.executablePath にパスを指定してください。";
  }
  return error.message;
}

module.exports = { checkSourceFile, errorMessage, formatSource, formattingChange, parseDiagnostics, isVirtualSource };
