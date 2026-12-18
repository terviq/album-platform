import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const sources = globSync(['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts']);
const imports = new Map(
  sources.map((file) => [
    resolve(file),
    ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles.map((i) => i.fileName),
  ]),
);

test('apps communicate through packages, never through another app source tree', () => {
  for (const [file, refs] of imports) {
    const workspace = file.slice(0, file.lastIndexOf(`${sep}src${sep}`));
    for (const ref of refs) {
      if (ref.startsWith('.')) {
        assert.ok(resolve(dirname(file), ref).startsWith(workspace + sep), `${file} → ${ref}`);
      }
      assert.doesNotMatch(ref, /^@album\/(api|web|worker)(\/|$)/);
      if (!file.startsWith(resolve('apps/api')) && !file.startsWith(resolve('apps/worker'))) {
        assert.doesNotMatch(ref, /^(pg|@nestjs|sharp|@prisma|drizzle-orm)(\/|$)/);
      }
    }
  }
});

test('viewer dependencies stay independent of the editor', () => {
  const seen = new Set();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    assert.ok(!file.includes(['features', 'editor', ''].join(sep)), file);
    for (const ref of imports.get(file)) {
      assert.doesNotMatch(ref, /^(react-konva|konva|fabric)(\/|$)/);
      if (!ref.startsWith('.')) continue;
      const path = resolve(dirname(file), ref).replace(/\.jsx?$/, '');
      const next = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
        .map((suffix) => resolve(path + suffix))
        .find((key) => imports.has(key));
      if (next) visit(next);
    }
  }
  visit(resolve('apps/web/src/pages/Viewer.tsx'));
});
