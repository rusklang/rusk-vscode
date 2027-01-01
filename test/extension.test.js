"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const Module = require("node:module");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

class Uri {
  constructor(fsPath, scheme = "vscode-remote", authority = "wsl+test") {
    Object.assign(this, { fsPath, scheme, authority });
  }

  static file(filename) {
    return new Uri(filename, "file", "");
  }

  with({ scheme, authority }) {
    return new Uri(this.fsPath, scheme, authority);
  }

  toString() {
    return this.scheme + "://" + this.authority + this.fsPath;
  }
}

class Range {
  constructor(start, end, endLine, endColumn) {
    this.start = typeof start === "number" ? { line: start, character: end } : start;
    this.end = typeof start === "number" ? { line: endLine, character: endColumn } : end;
  }
}

function createEditor(document, executable) {
  const events = {};
  const commands = {};
  const diagnostics = new Map();
  const notices = [];
  const registration = { dispose() {} };
  const subscribe = event => callback => {
    events[event] = callback;
    return registration;
  };
  const vscode = {
    Uri,
    Range,
    Location: class {
      constructor(uri, range) { Object.assign(this, { uri, range }); }
    },
    DiagnosticRelatedInformation: class {
      constructor(location, message) { Object.assign(this, { location, message }); }
    },
    Diagnostic: class {
      constructor(range, message, severity) {
        Object.assign(this, { range, message, severity });
      }
    },
    DiagnosticSeverity: { Error: 0 },
    EndOfLine: { LF: 1, CRLF: 2 },
    TextEdit: { replace: (range, newText) => ({ range, newText }) },
    languages: {
      createDiagnosticCollection: () => ({
        set: (uri, value) => diagnostics.set(uri.toString(), value),
        clear: () => diagnostics.clear(),
        dispose: () => diagnostics.clear(),
      }),
      registerDocumentFormattingEditProvider: (language, provider) => {
        assert.equal(language, "rusk");
        events.format = provider.provideDocumentFormattingEdits;
        return registration;
      },
    },
    workspace: {
      isTrusted: true,
      textDocuments: [document],
      getConfiguration: () => ({ get: (name, fallback) => name === "executablePath" ? executable : fallback }),
      onDidSaveTextDocument: subscribe("save"),
      onDidChangeTextDocument: subscribe("change"),
      onDidCloseTextDocument: subscribe("close"),
      onDidChangeConfiguration: subscribe("configuration"),
    },
    window: {
      activeTextEditor: { document },
      showErrorMessage: message => notices.push(message),
      showInformationMessage: message => notices.push(message),
    },
    commands: {
      registerCommand: (id, command) => {
        commands[id] = command;
        return registration;
      },
    },
  };
  const originalLoad = Module._load;
  const context = { subscriptions: [] };
  try {
    Module._load = function (request, ...args) {
      return request === "vscode" ? vscode : originalLoad.call(this, request, ...args);
    };
    require("../src/extension").activate(context);
  } finally {
    Module._load = originalLoad;
  }
  return { events, commands, diagnostics, notices, dispose: () => context.subscriptions.forEach(item => item.dispose()) };
}

const executable = process.env.RUSK_TEST_EXECUTABLE;

test("editor formatting and clickable saved-file diagnostics work with the Rusk CLI", { skip: !executable }, async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "rusk vscode 🍞 test "));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const source = path.join(directory, "main example.rusk");
  const helper = path.join(directory, "helper example.rusk");
  const project = 'include "helper example.rusk";\n';
  const invalid = 'wt "🍞", ;\n';
  await fs.writeFile(source, project);
  await fs.writeFile(helper, invalid);
  const document = {
    uri: new Uri(source),
    languageId: "rusk",
    version: 1,
    isDirty: true,
    eol: 1,
    content: "#interactive\nfn bump(ref n:Int){n+=1;}let n=1;bump(n);wt n;",
    getText() { return this.content; },
    positionAt(offset) {
      const lines = this.content.slice(0, offset).split(/\r?\n/);
      return { line: lines.length - 1, character: lines.at(-1).length };
    },
    get lineCount() { return this.content.split(/\r?\n/).length; },
    lineAt(line) { return { text: this.content.split(/\r?\n/)[line] }; },
  };
  const editor = createEditor(document, executable);
  t.after(editor.dispose);
  const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
  const edits = await editor.events.format(document, {}, token);
  assert.equal(edits.length, 1);
  assert.equal(edits[0].newText, "fn bump(ref n: Int) {\n    n += 1;\n}\nlet n = 1;\nbump(n);\nwt n;\n");
  assert.equal(await fs.readFile(source, "utf8"), project);
  assert.deepEqual(editor.notices, []);

  document.content = project;
  document.version++;
  document.isDirty = false;
  await editor.events.save(document);
  const helperUri = new Uri(helper);
  const [diagnostic] = editor.diagnostics.get(helperUri.toString());
  assert.match(diagnostic.message, /syntax error: unexpected ";"/);
  // The preceding emoji occupies two UTF-16 code units but one Rusk column.
  assert.deepEqual(diagnostic.range.start, { line: 0, character: invalid.indexOf(";") });
  assert.equal(diagnostic.source, "Rusk");

  editor.events.change({ document: { uri: helperUri }, contentChanges: [{}] });
  assert.deepEqual(editor.diagnostics.get(helperUri.toString()), []);
  await fs.writeFile(helper, "let n = 42;\nwt missing;\n");
  await editor.events.save(document);
  const [semantic] = editor.diagnostics.get(helperUri.toString());
  assert.match(semantic.message, /undefined variable 'missing'/);
  assert.deepEqual(semantic.range.start, { line: 1, character: 3 });

  await fs.writeFile(helper, "fn bump(ref n: Int) { n += 1; }\nlet n = 41; bump(n); wt n;\n");
  await editor.commands["rusk.checkFile"]();
  assert.deepEqual(editor.diagnostics.get(helperUri.toString()), []);
  assert.match(editor.notices.at(-1), /エラーはありません/);

  async function save(content) {
    document.content = content;
    document.version++;
    await fs.writeFile(source, content);
    await editor.events.save(document);
    return editor.diagnostics.get(document.uri.toString()) ?? [];
  }

  const generic = "fn double<T>(x:T)->T where T:Add<T, Output=T>{return x+x;} wt double(21);";
  assert.deepEqual(await save(generic), []);
  const [formatted] = await editor.events.format(document, {}, token);
  assert.match(formatted.newText, /where T: Add<T, Output = T>/);

  const missing = "fn double<T>(x:T)->T{return x+x;}";
  const errors = await save(missing);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].range.start.character, missing.indexOf("+"));
  assert.match(errors[0].message, /T: Add<T>/);
  assert.match(errors[0].message, /<stdlib\/core\/arithmetic.rusk>/);

  await fs.writeFile(helper, "trait Test { fn f(self); }\n");
  const [requirement] = await save(project + "struct S { x: Int; }\nimpl Test for S {}\n");
  assert.equal(requirement.range.start.line, 2);
  const [note] = requirement.relatedInformation;
  assert.equal(note.location.uri.toString(), helperUri.toString());
  assert.equal(note.location.range.start.character, 16);
  assert.equal(note.message, "required here");
  editor.events.change({ document: { uri: helperUri }, contentChanges: [{}] });
  assert.deepEqual(editor.diagnostics.get(document.uri.toString()), []);

  const overloads = await save('fn f(x:Int){}\nfn f(x:Bool){}\nf("s");');
  assert.equal(overloads.length, 1);
  assert.equal(overloads[0].range.start.line, 2);
  assert.deepEqual(overloads[0].relatedInformation.map(info => info.location.range.start.line), [0, 1]);

  const wrapper = 'fn wrap<F:Callable>(f:F){wt [1].any(f);}';
  await fs.writeFile(helper, wrapper + "\n");
  assert.deepEqual(await save(project + "wrap((x:Int)=>x);\n"), []);
  const nested = editor.diagnostics.get(helperUri.toString());
  assert.equal(nested.length, 1);
  assert.deepEqual(nested[0].range.start, { line: 0, character: wrapper.indexOf("any") });
  assert.match(nested[0].message, /expected Bool, got Int/);
  assert.match(nested[0].message, /<stdlib\/algorithms\/sequence.rusk>/);
  const frames = nested[0].relatedInformation;
  assert.deepEqual(frames.map(frame => frame.message), ["while instantiating 'any'", "while instantiating 'wrap'"]);
  assert.equal(frames[0].location.uri.toString(), helperUri.toString());
  assert.equal(frames[1].location.uri.toString(), document.uri.toString());
  assert.deepEqual(frames[1].location.range.start, { line: 1, character: 0 });
  assert.deepEqual(await save(project + "wrap((x:Int)=>x>0);\n"), []);
  assert.deepEqual(editor.diagnostics.get(helperUri.toString()), []);

  document.content = "let broken = ;\n";
  document.version++;
  await fs.writeFile(source, document.content);
  await editor.events.save(document);
  const [syntax] = editor.diagnostics.get(document.uri.toString());
  assert.match(syntax.message, /syntax error/i);
  assert.deepEqual(syntax.range.start, { line: 0, character: document.content.indexOf(";") });
  editor.events.close(document);
  assert.deepEqual(editor.diagnostics.get(document.uri.toString()), []);
});
