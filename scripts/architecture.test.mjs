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
const declared = new Map(
  globSync(['apps/*/package.json', 'packages/*/package.json']).map((file) => {
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    return [
      resolve(dirname(file)),
      new Set(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })),
    ];
  }),
);

const workspaceOf = (file) => file.slice(0, file.lastIndexOf(`${sep}src${sep}`));
const isTest = (file) => /\.test\.tsx?$/.test(file);
const packageName = (ref) =>
  ref
    .split('/')
    .slice(0, ref.startsWith('@') ? 2 : 1)
    .join('/');

// Resolves a relative specifier to a scanned source file. Assets such as CSS have no entry.
function target(graph, file, ref) {
  const path = resolve(dirname(file), ref).replace(/\.jsx?$/, '');
  return ['', '.ts', '.tsx', `${sep}index.ts`, `${sep}index.tsx`]
    .map((suffix) => path + suffix)
    .find((key) => graph.has(key));
}

// A path alias would hide an import from every rule below, so each bare specifier must be a
// declared dependency of its own workspace.
function undeclared(graph, manifests) {
  const found = [];
  for (const [file, refs] of graph) {
    const allowed = manifests.get(workspaceOf(file)) ?? new Set();
    for (const ref of refs) {
      if (ref.startsWith('.') || ref.startsWith('node:')) continue;
      if (!allowed.has(packageName(ref))) found.push(`${file} → ${ref}`);
    }
  }
  return found;
}

// Feature folders own their data. Another feature may use only what the owner's index exports.
// Composition roots outside these areas (app module, pages, worker main) wire features directly.
const areas = [
  ['apps', 'api', 'src', 'modules'],
  ['apps', 'web', 'src', 'features'],
  ['apps', 'worker', 'src', 'jobs'],
].map((parts) => resolve(...parts) + sep);

function crossFeature(graph) {
  const found = [];
  for (const [file, refs] of graph) {
    for (const ref of refs.filter((r) => r.startsWith('.'))) {
      const to = resolve(dirname(file), ref);
      const area = areas.find((root) => to.startsWith(root));
      if (!area || !file.startsWith(area)) continue;
      const owner = to.slice(area.length).split(sep)[0];
      if (file.startsWith(area + owner + sep)) continue;
      const entry = target(graph, file, ref);
      if (!entry || !/^index\.tsx?$/.test(entry.slice((area + owner + sep).length))) {
        found.push(`${file} → ${ref}`);
      }
    }
  }
  return found;
}

// Shared packages run in the browser, the API and the worker alike.
function impurePackages(graph) {
  const root = resolve('packages') + sep;
  const found = [];
  for (const [file, refs] of graph) {
    if (!file.startsWith(root) || isTest(file)) continue;
    for (const ref of refs) if (ref.startsWith('node:')) found.push(`${file} → ${ref}`);
  }
  return found;
}

function editorReach(graph, entry) {
  const found = [];
  const seen = new Set();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    if (file.includes(['features', 'editor', ''].join(sep))) found.push(file);
    for (const ref of graph.get(file)) {
      if (/^(react-konva|konva|fabric)(\/|$)/.test(ref)) found.push(`${file} → ${ref}`);
      if (!ref.startsWith('.')) continue;
      const next = target(graph, file, ref);
      if (next) visit(next);
      else if (/\.[jt]sx?$/.test(ref) || !/\.\w+$/.test(ref))
        found.push(`${file} → ${ref} (unresolved)`);
    }
  }
  visit(entry);
  return found;
}

const viewer = resolve('apps/web/src/pages/Viewer.tsx');
const web = (...parts) => resolve('apps/web/src', ...parts);
const api = (...parts) => resolve('apps/api/src', ...parts);

test('apps communicate through packages, never through another app source tree', () => {
  for (const [file, refs] of imports) {
    const workspace = workspaceOf(file);
    for (const ref of refs) {
      if (ref.startsWith('.')) {
        assert.ok(resolve(dirname(file), ref).startsWith(workspace + sep), `${file} → ${ref}`);
      }
      assert.doesNotMatch(ref, /^@album\/(api|web|worker)(\/|$)/);
      // The viewer check follows relative imports only, so shared packages must stay canvas-free.
      if (file.startsWith(resolve('packages'))) {
        assert.doesNotMatch(ref, /^(react-konva|konva|fabric)(\/|$)/);
      }
      if (!file.startsWith(resolve('apps/api')) && !file.startsWith(resolve('apps/worker'))) {
        assert.doesNotMatch(ref, /^(pg|@nestjs|sharp|@prisma|drizzle-orm)(\/|$)/);
      }
    }
  }
});

test('viewer dependencies stay independent of the editor', () => {
  assert.deepEqual(editorReach(imports, viewer), []);
  const graph = new Map([
    [viewer, ['./Shared', './viewer.css']],
    [web('pages', 'Shared.tsx'), ['../features/editor/Tool']],
    [web('features', 'editor', 'Tool.tsx'), ['konva']],
  ]);
  assert.equal(editorReach(graph, viewer).length, 2);
  assert.match(editorReach(new Map([[viewer, ['./Missing']]]), viewer)[0], /unresolved/);
});

test('bare imports are declared dependencies, so path aliases cannot bypass the boundaries', () => {
  assert.deepEqual(undeclared(imports, declared), []);
  const manifests = new Map([[resolve('apps/web'), new Set(['react', '@album/contracts'])]]);
  const graph = new Map([
    [viewer, ['react', 'react/jsx-runtime', '@album/contracts', 'node:path', './local']],
  ]);
  assert.deepEqual(undeclared(graph, manifests), []);
  for (const alias of ['@/features/editor/Tool', '~/features/editor', 'features/editor', 'konva']) {
    assert.equal(undeclared(new Map([[viewer, [alias]]]), manifests).length, 1, alias);
  }
});

test('feature folders reach each other only through an index entry', () => {
  assert.deepEqual(crossFeature(imports), []);
  const graph = new Map([
    [api('modules', 'photos', 'photos.service.ts'), ['../roster/index.js', './photos.repo.js']],
    [api('modules', 'photos', 'photos.repo.ts'), ['../roster']],
    [api('modules', 'roster', 'index.ts'), ['./roster.repo.js']],
    [api('modules', 'roster', 'roster.repo.ts'), []],
    [api('app.module.ts'), ['./modules/roster/roster.repo.js']],
  ]);
  assert.deepEqual(crossFeature(graph), []);
  for (const [file, ref] of [
    [api('modules', 'photos', 'photos.service.ts'), '../roster/roster.repo.js'],
    [api('modules', 'photos', 'photos.repo.ts'), '../roster/roster.repo'],
    [web('features', 'viewer', 'Page.tsx'), '../editor/internal/state'],
  ]) {
    const broken = new Map([...graph, [file, [ref]]]);
    broken.set(web('features', 'editor', 'internal', 'state.ts'), []);
    assert.equal(crossFeature(broken).length, 1, ref);
  }
});

test('shared packages stay free of Node built-ins outside tests', () => {
  assert.deepEqual(impurePackages(imports), []);
  const file = (name) => resolve('packages/contracts/src', name);
  assert.equal(impurePackages(new Map([[file('index.ts'), ['node:crypto', 'zod']]])).length, 1);
  assert.deepEqual(impurePackages(new Map([[file('index.test.ts'), ['node:test']]])), []);
});
