import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

test("CRM controls use custom tooltips rather than native title attributes", () => {
  const root = new URL("../src/", import.meta.url);
  const issues = [];
  for (const file of readdirSync(root, { recursive: true }).filter((path) => /\.[jt]sx?$/.test(path))) {
    const source = ts.createSourceFile(file, readFileSync(new URL(file.replaceAll("\\", "/"), root), "utf8"),
      ts.ScriptTarget.Latest, true, /\.tsx?$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.JSX);
    function visit(node) {
      if (ts.isJsxAttribute(node) && node.name.getText(source) === "title"
        && /^[a-z]/.test(node.parent.parent.tagName.getText(source))
        && node.parent.parent.tagName.getText(source) !== "iframe") {
        issues.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(issues, []);
});
