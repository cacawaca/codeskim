#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import { relative } from 'node:path';
import { parseArgs } from 'node:util';
import { codeFiles, countItems, estimateTokens, formatOutline, isGenerated, languageOf, numberedLines, outline } from '../src/index.js';

const USAGE = `codeskim - print the outline of code files instead of their full text

Usage:
  codeskim <file|folder>...          classes, functions, methods and types with signatures and line numbers
  codeskim <file> --lines 40-80      print a part of the file (40 = one line, 40- = to the end)

Options:
  --no-doc        leave out the first line of doc comments
  --json          machine-readable outline
  --version, --help

Languages: JavaScript, TypeScript, JSX, TSX, Python, Go, C#, Java, Rust.
Token numbers are estimates (~): characters / 4, non-ASCII characters / 2.

Exit codes: 0 ok, 1 nothing to outline (no supported code files), 2 bad usage or unreadable file.
`;

class UsageError extends Error {}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      lines: { type: 'string' }, 'no-doc': { type: 'boolean' }, json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) {
    console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
    return 0;
  }
  if (values.help) { process.stdout.write(USAGE); return 0; }
  if (!positionals.length) { process.stderr.write(USAGE); return 2; }
  if (values.lines !== undefined) return printLines(positionals, values.lines);
  return skim(positionals, values);
}

function printLines(paths, range) {
  const match = /^(\d+)(-(\d*))?$/.exec(range);
  const from = Number(match?.[1]);
  const to = match?.[2] ? Number(match[3] || Infinity) : from;
  if (!match || from < 1 || to < from) throw new UsageError(`--lines expects a range such as 40-80, got "${range}".`);
  if (paths.length !== 1 || statSync(paths[0]).isDirectory()) throw new UsageError('--lines needs exactly one file.');
  const { text, total } = numberedLines(readFileSync(paths[0], 'utf8'), from, to);
  if (from > total) throw new UsageError(`${paths[0]} has only ${total} lines.`);
  console.log(text);
  return 0;
}

function skim(paths, { json, 'no-doc': noDoc }) {
  const files = [];
  for (const path of paths) {
    if (statSync(path).isDirectory()) files.push(...codeFiles(path));
    else if (languageOf(path)) files.push(path);
    else console.error(`Skipped ${path}: not a supported language.`);
  }
  const results = [];
  for (const file of new Set(files)) {
    const text = readFileSync(file, 'utf8');
    const path = displayPath(file);
    if (isGenerated(text)) { console.error(`Skipped ${path}: looks minified.`); continue; }
    const result = outline(text, languageOf(file));
    const body = formatOutline(result, { docs: !noDoc });
    results.push({ path, language: languageOf(file), tokens: { full: estimateTokens(text), skim: estimateTokens(body) }, body, empty: !countItems(result), ...result });
  }
  if (!results.length) { console.error('No supported code files found.'); return 1; }

  if (json) {
    console.log(JSON.stringify(results.map(({ body, empty, ...rest }) => rest), null, 2));
    return 0;
  }
  for (const { path, tokens, body, empty } of results) {
    console.log(`${path}  ~${count(tokens.full)} -> ~${count(tokens.skim)} tokens`);
    if (body) console.log(body);
    if (empty) console.log('  (no functions, classes or types)');
    console.log('');
  }
  if (results.length > 1) {
    const sum = (key) => results.reduce((total, r) => total + r.tokens[key], 0);
    console.log(`${results.length} files  ~${count(sum('full'))} -> ~${count(sum('skim'))} tokens`);
  }
  return 0;
}

// Relative to the current folder unless that would climb out of it.
function displayPath(file) {
  const path = relative('.', file);
  return (path.startsWith('..') ? file : path).replaceAll('\\', '/');
}

const count = (n) => n.toLocaleString('en-US');

// `codeskim src | head` closes the pipe early.
process.stdout.on('error', (error) => { if (error.code !== 'EPIPE') throw error; process.exit(); });

try {
  process.exitCode = main();
} catch (error) {
  if (error.code?.startsWith('ERR_PARSE_ARGS')) console.error(`${error.message}\n\n${USAGE}`);
  else if (error instanceof UsageError) console.error(error.message);
  else if (error.code === 'ENOENT') console.error(`No such file or folder: ${error.path}`);
  else if (error.path) console.error(`Cannot read ${error.path}: ${error.code}`);
  else console.error(error);
  process.exitCode = 2;
}
