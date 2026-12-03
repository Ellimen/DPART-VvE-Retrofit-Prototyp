import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import ts from "typescript";

// Render actual TSX components without a browser or another runtime dependency.
// Generated modules live in a temporary directory, never in the app checkout.
export function uiModules(overrides = {}) {
  const directory = mkdtempSync(join(tmpdir(), "vve-ui-render-"));
  const require = createRequire(import.meta.url), compiled = new Map();
  function compile(path) {
    if (compiled.has(path)) return compiled.get(path);
    const output = join(directory, compiled.size + ".mjs"); compiled.set(path, output);
    let code = ts.transpileModule(overrides[path] ?? readFileSync(path, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const source = ts.createSourceFile(path, code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS), edits = [];
    for (const statement of source.statements) {
      if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier) continue;
      const specifier = statement.moduleSpecifier.text;
      if (specifier.startsWith("node:")) continue;
      let target;
      if (specifier.startsWith(".")) {
        const base = resolve(dirname(path), specifier);
        target = [base, base + ".ts", base + ".tsx", base + ".js"].find(p => existsSync(p));
        if (!target) throw new Error("Unresolved UI import: " + specifier);
        target = compile(target);
      } else target = require.resolve(specifier);
      edits.push({ start: statement.moduleSpecifier.getStart(source), end: statement.moduleSpecifier.end, value: JSON.stringify(pathToFileURL(target).href) });
    }
    for (const edit of edits.reverse()) code = code.slice(0, edit.start) + edit.value + code.slice(edit.end);
    writeFileSync(output, code);
    return output;
  }
  return { load: path => import(pathToFileURL(compile(resolve(path))).href), close: () => rmSync(directory, { recursive: true, force: true }) };
}
