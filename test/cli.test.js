import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/codeskim.js', import.meta.url));
let dir;
const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: 'utf8' });

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'codeskim-'));
  mkdirSync(join(dir, 'src'));
  mkdirSync(join(dir, 'node_modules'));
  writeFileSync(join(dir, 'src', 'a.js'), '// one\nexport function first(a) {\n  return a\n}\n');
  writeFileSync(join(dir, 'src', 'b.py'), 'def second():\r\n    pass\r\n');
  writeFileSync(join(dir, 'node_modules', 'c.js'), 'function hidden() {}');
  writeFileSync(join(dir, 'note.txt'), 'text');
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('outlines a folder and skips node_modules', () => {
  const { status, stdout } = run('.');
  assert.equal(status, 0);
  assert.match(stdout, /^src\/a\.js {2}~\d+ -> ~\d+ tokens\n {5}2-4|2-4 {2}export function first\(a\)/);
  assert.match(stdout, /def second\(\)/);
  assert.match(stdout, /2 files/);
  assert.doesNotMatch(stdout, /hidden/);
});

test('--lines', () => {
  assert.equal(run('src/a.js', '--lines', '2-3').stdout, '2  export function first(a) {\n3    return a\n');
  assert.equal(run('src/a.js', '--lines', '4-').stdout, '4  }\n');
  assert.equal(run('note.txt', '--lines', '1').stdout, '1  text\n');
  assert.equal(run('src/b.py', '--lines', '1-99').stdout, '1  def second():\n2      pass\n');
  for (const range of ['9', '0', '3-2', 'x', '']) assert.equal(run('src/a.js', '--lines', range).status, 2, range);
  assert.equal(run('src', '--lines', '1').status, 2);
});

test('--json', () => {
  const [file] = JSON.parse(run('src/a.js', '--json').stdout);
  assert.equal(file.path, 'src/a.js');
  assert.deepEqual([file.items[0].name, file.items[0].line, file.items[0].endLine], ['first', 2, 4]);
});

test('errors are one line, with documented exit codes', () => {
  const missing = run('nope.js');
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /^No such file or folder: .*nope\.js\n$/);
  assert.equal(run('note.txt').status, 1);
  assert.equal(run().status, 2);
  assert.equal(run('.', '--nope').status, 2);
  assert.equal(run('--help').status, 0);
  assert.match(run('--version').stdout, /^\d+\.\d+\.\d+\n$/);
});
