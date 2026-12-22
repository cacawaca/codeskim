import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { outlineCsharpJava } from './csharp-java.js';
import { outlineGo } from './go.js';
import { outlineJs } from './javascript.js';
import { outlinePython } from './python.js';
import { outlineRust } from './rust.js';
import { langOf } from './scanner.js';
import { Source } from './source.js';

const PARSERS = {
  jsx: outlineJs, ts: outlineJs, tsx: outlineJs, python: outlinePython, go: outlineGo, csharp: outlineCsharpJava, java: outlineCsharpJava, rust: outlineRust,
};
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'vendor', 'target', 'bin', 'obj', 'out', '__pycache__', '.venv', 'venv', '.next', 'site-packages']);
const MAX_LIST = 260;

export const languageOf = (path) => (PARSERS[langOf(path)] ? langOf(path) : null);

// { imports, constants: [{ name, line }], items: [{ kind, name, signature, line, endLine, doc?, exported?, fields?, children? }], doc? }
export function outline(text, language) {
  const parse = PARSERS[language];
  if (!parse) throw new Error(`Unsupported language: ${language}`);
  return parse(new Source(text.replace(/^\uFEFF/, ' '), language));
}

// Estimate: 4 characters per token, 2 for non-ASCII text.
export function estimateTokens(text) {
  const wide = text.match(/[^\x00-\x7f]/g)?.length ?? 0;
  return Math.ceil((text.length - wide) / 4 + wide / 2);
}

export function formatOutline({ imports, constants, items, doc }, { docs = true } = {}) {
  const width = Math.max(0, ...flat(items).map(range).map((r) => r.length));
  const pad = ' '.repeat(width + 2);
  const lines = [];
  if (doc && docs) lines.push(`${pad}// ${doc}`);
  if (imports) lines.push(`${pad}imports: ${imports}`);
  if (constants.length) lines.push(`${pad}constants: ${shorten(constants.map((c) => c.name))}`);
  const print = (item, depth) => {
    const indent = '  '.repeat(depth);
    lines.push(`${range(item).padStart(width)}  ${indent}${item.signature}${docs && item.doc ? `  // ${item.doc}` : ''}`);
    if (item.fields?.length) lines.push(`${pad}${indent}  { ${shorten(item.fields)} }`);
    for (const child of item.children ?? []) print(child, depth + 1);
  };
  for (const item of items) print(item, 0);
  return lines.join('\n');
}

const range = ({ line, endLine }) => (line === endLine ? `${line}` : `${line}-${endLine}`);
const flat = (items) => items.flatMap((item) => [item, ...flat(item.children ?? [])]);

function shorten(names) {
  let text = '';
  for (const [i, name] of names.entries()) {
    if (i && text.length + name.length > MAX_LIST) return `${text}; +${names.length - i} more`;
    text += (i ? '; ' : '') + name;
  }
  return text;
}

export const countItems = ({ items }) => flat(items).length;

export function numberedLines(text, from, to) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r?\n$/, '').split(/\r?\n/);
  const last = Math.min(to, lines.length);
  const width = String(last).length;
  return { total: lines.length, text: lines.slice(from - 1, last).map((line, i) => `${String(from + i).padStart(width)}  ${line}`).join('\n') };
}

// Code files under a folder, in a stable order.
export function* codeFiles(dir) {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) yield* codeFiles(path); } else if (entry.isFile() && languageOf(entry.name) && !/\.min\.[cm]?js$/.test(entry.name)) yield path;
  }
}

export const isGenerated = (text) => text.length > 20_000 && text.length / (text.split('\n').length) > 500;
