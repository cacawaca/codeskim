import { docLine } from './source.js';

const PREFIX = /^(?:pub(?:\s*\([^)]*\))?\s+|default\s+|const\s+(?=(?:async|unsafe|extern|fn)\b)|async\s+|unsafe\s+|extern\s+"[^"]*"\s+(?=fn\b)|extern\s+(?=fn\b))*/;

export function outlineRust(src) {
  const result = { imports: 0, constants: [], items: [] };
  items(src, 0, src.code.length, result.items, result);
  const moduleDoc = /^\s*((?:\/\/!.*\s*)+)/.exec(src.text);
  const doc = moduleDoc && docLine(moduleDoc[1]);
  if (doc) result.doc = doc;
  return result;
}

function items(src, from, to, list, result, owner = null) {
  const { code } = src;
  for (let i = from; (i = src.skipSpace(i, to)) < to;) {
    if (code[i] === ';' || code[i] === '}') { i++; continue; }
    const start = i;
    let testOnly = false;
    while (code[i] === '#') {
      const open = code.indexOf('[', i);
      if (open < 0) return;
      testOnly ||= /^cfg\s*\(\s*test\s*\)/.test(code.slice(open + 1, open + 30));
      i = src.skipSpace(src.jump(open), to);
    }
    const head = i;
    const keywordAt = head + PREFIX.exec(code.slice(head, head + 200))[0].length;
    const keyword = src.word(keywordAt);
    const nameAt = src.skipSpace(keywordAt + keyword.length, to);
    const name = src.word(nameAt);
    const stop = headerEnd(src, keywordAt, to);
    const end = code[stop] === '{' ? src.jump(stop) : statementEnd(src, stop, to);
    const add = (kind, itemName, extra, itemEnd = end) => {
      const doc = src.docAbove(start, false);
      list.push(src.item(kind, itemName, src.slice(head, stop), start, itemEnd, { ...(doc && { doc }), ...extra }));
    };
    i = end;

    if (keyword === 'use' || (keyword === 'extern' && name === 'crate')) {
      result.imports++;
      i = statementEnd(src, keywordAt, to);
    } else if (keyword === 'fn') add(owner ? 'method' : 'function', name);
    else if (keyword === 'mod') {
      const children = [];
      if (code[stop] === '{' && !testOnly) items(src, stop + 1, end - 1, children, result);
      add('module', name, children.length ? { children } : {});
    } else if (keyword === 'struct' || keyword === 'enum' || keyword === 'union') {
      if (code[stop] === '{') add(keyword, name, { fields: entries(src, stop + 1, end - 1) });
      else add(keyword, name);
    } else if (keyword === 'trait' || keyword === 'impl') {
      const children = [];
      const extra = { fields: [], children };
      if (code[stop] === '{') items(src, stop + 1, end - 1, children, result, extra);
      if (!extra.fields.length) delete extra.fields;
      add(keyword, keyword === 'trait' ? name : src.slice(nameAt, stop, 80), extra);
    } else if (keyword === 'extern' && code[stop] === '{') items(src, stop + 1, end - 1, list, result);
    else if (keyword === 'type' || keyword === 'const' || keyword === 'static') {
      if (owner) owner.fields.push(src.slice(keywordAt, stop, 80));
      else if (keyword === 'type') { const semi = statementEnd(src, stop, to); list.push(src.item('type', name, src.slice(head, semi - 1), start, semi)); } else result.constants.push({ name: name === 'mut' ? src.word(src.skipSpace(nameAt + 3)) : name, line: src.lineAt(start) });
    } else if (keyword === 'macro_rules') {
      const macro = src.word(src.skipSpace(code.indexOf('!', keywordAt) + 1));
      list.push(src.item('macro', macro, `macro_rules! ${macro}`, start, end));
    } else if (code[keywordAt + keyword.length] === '!') { // a macro call
      const open = src.skipSpace(keywordAt + keyword.length + 1, to);
      i = /[([{]/.test(code[open] ?? '') ? src.jump(open) : end;
    }
    if (i <= start) i = start + 1;
  }
}

// The `{`, `;` or `=` that ends a header.
function headerEnd(src, i, to) {
  const { code } = src;
  while (i < to) {
    const c = code[i];
    if (c === '(' || c === '[') i = src.jump(i);
    else if (c === '<') i = src.skipAngles(i) || i + 1;
    else if (c === '{' || c === ';' || c === '}' || (c === '=' && code[i + 1] !== '=' && code[i + 1] !== '>')) return i;
    else i++;
  }
  return to;
}

function statementEnd(src, i, to) {
  while (i < to && src.code[i] !== ';') i = /[([{]/.test(src.code[i]) ? src.jump(i) : i + 1;
  return Math.min(i + 1, to);
}

// Struct fields or enum variants.
function entries(src, from, to) {
  const { code } = src;
  const list = [];
  let start = from;
  for (let i = from; i <= to; i++) {
    if (i < to && /[([{]/.test(code[i])) { i = src.jump(i) - 1; continue; }
    if (i < to && code[i] === '<') { i = (src.skipAngles(i) || i + 1) - 1; continue; }
    if (i < to && code[i] !== ',') continue;
    let at = src.skipSpace(start, i);
    while (code[at] === '#' && at < i) at = src.skipSpace(src.jump(code.indexOf('[', at)), i);
    const entry = at < i ? src.slice(at, i, 80) : '';
    if (entry) list.push(entry);
    start = i + 1;
  }
  return list;
}
