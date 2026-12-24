"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const vscode = require("vscode");
const { checkSourceFile, errorMessage, formatSource, formattingChange, parseDiagnostics, isVirtualSource } = require("./cli");

const language = "rusk";

function isFile(document) {
  return document.uri.scheme === "file" || document.uri.scheme === "vscode-remote";
}

function settings(document) {
  return vscode.workspace.getConfiguration("rusk", document.uri);
}

function executable(document) {
  return settings(document).get("executablePath", "rusk").trim() || "rusk";
}

function checkTrusted(showMessage) {
  if (vscode.workspace.isTrusted) {
    return true;
  }
  if (showMessage) {
    vscode.window.showInformationMessage("Rusk を実行するにはワークスペースを信頼してください。");
  }
  return false;
}

async function formatDocument(document, _options, token) {
  if (token.isCancellationRequested || !checkTrusted(true)) {
    return [];
  }
  const before = document.getText();
  const version = document.version;
  const controller = new AbortController();
  const cancel = token.onCancellationRequested(() => controller.abort());
  try {
    const result = await formatSource(executable(document), before, {
      cwd: isFile(document) ? path.dirname(document.uri.fsPath) : undefined,
      signal: controller.signal,
    });
    if (token.isCancellationRequested || document.version !== version || document.isClosed) {
      return [];
    }
    if (result.code !== 0) {
      const diagnostic = parseDiagnostics(result.stderr)[0];
      const detail = diagnostic ? diagnostic.line + "行目 " + diagnostic.message : result.stderr.trim();
      vscode.window.showErrorMessage("Rusk の整形に失敗しました。 " + detail);
      return [];
    }
    const eol = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
    const change = formattingChange(before, result.stdout, eol);
    if (!change) {
      return [];
    }
    const range = new vscode.Range(document.positionAt(change.start), document.positionAt(change.end));
    return [vscode.TextEdit.replace(range, change.text)];
  } catch (error) {
    if (!token.isCancellationRequested && document.version === version && !document.isClosed) {
      vscode.window.showErrorMessage(errorMessage(error));
    }
    return [];
  } finally {
    cancel.dispose();
  }
}

function makeDiagnostic(uri, range, message) {
  const diagnostic = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Error);
  diagnostic.source = "Rusk";
  return { uri, diagnostic };
}

function atStart(document, message) {
  return makeDiagnostic(document.uri, new vscode.Range(0, 0, 0, 0), message);
}

// Rusk reports one-based Unicode character columns. VS Code uses UTF-16 offsets.
function characterOffset(line, count) {
  let offset = 0;
  for (const character of line) {
    if (count-- === 0) {
      break;
    }
    offset += character.length;
  }
  return offset;
}

async function locateSource(document, cwd, report) {
  if (isVirtualSource(report.file)) {
    return null;
  }
  const filename = path.resolve(cwd, report.file);
  const localUri = vscode.Uri.file(filename);
  const uri = localUri.with({ scheme: document.uri.scheme, authority: document.uri.authority });
  const opened = vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString());
  if (opened?.isDirty) {
    return undefined;
  }
  let row = report.line - 1;
  let text;
  try {
    if (opened) {
      row = Math.min(row, opened.lineCount - 1);
      text = opened.lineAt(row).text;
    } else {
      const lines = (await fs.readFile(filename, "utf8")).split(/\r?\n/);
      row = Math.min(row, lines.length - 1);
      text = lines[row];
    }
  } catch {
    return null;
  }
  const start = characterOffset(text, report.column - 1);
  const end = characterOffset(text, report.column);
  return new vscode.Location(uri, new vscode.Range(row, start, row, end));
}

function describe(report) {
  return report.file + ":" + report.line + ":" + report.column + " " + report.message;
}

async function locateDiagnostic(document, cwd, report) {
  const location = await locateSource(document, cwd, report);
  if (location === undefined) return; // Unsaved changes invalidate the position.
  const result = location
    ? makeDiagnostic(location.uri, location.range, report.message)
    : atStart(document, describe(report));
  for (const note of report.related ?? []) {
    const target = await locateSource(document, cwd, note);
    if (target) {
      (result.diagnostic.relatedInformation ??= []).push(new vscode.DiagnosticRelatedInformation(target, note.message));
    } else if (target === null) {
      // Embedded standard library sources have no on-disk editor location.
      result.diagnostic.message += "\n" + describe(note);
    }
  }
  return result;
}

function activate(context) {
  const collection = vscode.languages.createDiagnosticCollection(language);
  const checks = new Map();
  const reportsByEntry = new Map();

  function replaceReports(entry, reports) {
    const oldReports = reportsByEntry.get(entry) ?? [];
    if (reports.length) {
      reportsByEntry.set(entry, reports);
    } else {
      reportsByEntry.delete(entry);
    }
    const affected = new Map([...oldReports, ...reports].map(report => [report.uri.toString(), report.uri]));
    for (const [key, uri] of affected) {
      const diagnostics = new Map();
      for (const entryReports of reportsByEntry.values()) {
        for (const report of entryReports) {
          if (report.uri.toString() === key) {
            const { range, message } = report.diagnostic;
            diagnostics.set(JSON.stringify([range.start.line, range.start.character, message]), report.diagnostic);
          }
        }
      }
      collection.set(uri, Array.from(diagnostics.values()));
    }
  }

  function invalidate(document, contentsChanged = false) {
    const key = document.uri.toString();
    checks.get(key)?.abort();
    checks.delete(key);
    for (const [entry, reports] of reportsByEntry) {
      if (entry === key || (contentsChanged && reports.some(report =>
        report.uri.toString() === key ||
        report.diagnostic.relatedInformation?.some(info => info.location.uri.toString() === key)))) {
        replaceReports(entry, []);
      }
    }
  }

  async function checkFile(document, explicit = false) {
    if (document?.languageId !== language || !checkTrusted(explicit)) {
      return;
    }
    if (!isFile(document) || document.isDirty) {
      if (explicit) {
        vscode.window.showInformationMessage("診断する Rusk ファイルを保存してください。");
      }
      return;
    }

    const key = document.uri.toString();
    const version = document.version;
    const cwd = path.dirname(document.uri.fsPath);
    const controller = new AbortController();
    checks.get(key)?.abort();
    checks.set(key, controller);
    const isCurrent = () => checks.get(key) === controller && document.version === version && !document.isClosed;
    try {
      const result = await checkSourceFile(executable(document), document.uri.fsPath, { cwd, signal: controller.signal });
      if (!isCurrent()) {
        return;
      }
      const positions = parseDiagnostics(result.stderr);
      const reports = await Promise.all(positions.map(report => locateDiagnostic(document, cwd, report)));
      if (!isCurrent()) {
        return;
      }
      if (result.code !== 0 && positions.length === 0) {
        reports.push(atStart(document, result.stderr.trim() || "Rusk の検査に失敗しました。"));
      }
      replaceReports(key, reports.filter(Boolean));
      if (explicit && result.code === 0) {
        vscode.window.showInformationMessage("Rusk の検査が完了しました。エラーはありません。");
      }
    } catch (error) {
      if (isCurrent()) {
        replaceReports(key, [atStart(document, errorMessage(error))]);
      }
    } finally {
      if (checks.get(key) === controller) {
        checks.delete(key);
      }
    }
  }

  function clearChecks() {
    for (const controller of checks.values()) {
      controller.abort();
    }
    checks.clear();
    reportsByEntry.clear();
    collection.clear();
  }

  context.subscriptions.push(
    { dispose: clearChecks },
    collection,
    vscode.languages.registerDocumentFormattingEditProvider(language, { provideDocumentFormattingEdits: formatDocument }),
    vscode.commands.registerCommand("rusk.checkFile", () => checkFile(vscode.window.activeTextEditor?.document, true)),
    vscode.workspace.onDidSaveTextDocument(document => {
      if (document.languageId === language && settings(document).get("checkOnSave", true)) {
        return checkFile(document);
      }
    }),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (event.contentChanges.length) {
        invalidate(event.document, true);
      }
    }),
    vscode.workspace.onDidCloseTextDocument(invalidate),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration("rusk")) {
        clearChecks();
      }
    }),
  );
}

module.exports = { activate };
