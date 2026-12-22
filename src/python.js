import { docLine } from './source.js';

export function outlinePython(src) {
  const lines = logicalLines(src);
  const result = { imports: 0, constants: [], items: [] };
  const doc = docstring(src, lines[0]);
  if (doc) result.doc = doc;
  block(src, lines, 0, -1, result.items, null, result);
  return result;
}

// Statements with their indentation. Brackets, strings and backslashes join physical lines.
function logicalLines(src) {
  const { code } = src;
  const lines = [];
  let i = 0;
  while (i < code.length) {
    let indent = 0;
    for (; code[i] === ' ' || code[i] === '\t' || code[i] === '\f'; i++) indent = code[i] === '\t' ? (Math.floor(indent / 8) + 1) * 8 : code[i] === '\f' ? 0 : indent + 1;
    const start = i;
    i = advance(src, i, (c) => c === '\n');
    if (code.slice(start, i).trim()) lines.push({ start, end: i, indent });
    i++;
  }
  return lines;
}

function advance(src, i, stop) {
  const { code } = src;
  while (i < code.length && !stop(code[i])) {
    if (src.stringEnd.has(i)) i = src.stringEnd.get(i);
    else if (/[([{]/.test(code[i]) && src.pairs.has(i)) i = src.jump(i);
    else if (code[i] === '\\') i += code[i + 1] === '\r' ? 3 : 2;
    else i++;
  }
  return Math.min(i, code.length);
}

// Reads the lines indented deeper than `indent`. Function bodies are skipped, `if`/`try`/`with` blocks are looked into.
function block(src, lines, from, indent, items, owner, result) {
  let decorators = [];
  let i = from;
  while (i < lines.length && lines[i].indent > indent) {
    const line = lines[i];
    const head = src.code.slice(line.start, line.end);
    if (head[0] === '@') { decorators.push(line); i++; continue; }
    const definition = /^(?:async\s+def|def|class)\s+([\p{ID_Start}_][\p{ID_Continue}]*)/u.exec(head);
    if (!definition) {
      statement(src, line, head, owner, result);
      decorators = [];
      i++;
      continue;
    }
    const colon = advance(src, line.start, (c) => c === ':');
    const isClass = head.startsWith('class');
    let next = i + 1;
    const extra = {};
    if (isClass) {
      extra.fields = [];
      extra.children = [];
      next = block(src, lines, i + 1, line.indent, extra.children, extra, result);
      if (!extra.fields.length) delete extra.fields;
    } else while (next < lines.length && lines[next].indent > line.indent) next++;
    const doc = lines[i + 1]?.indent > line.indent && docstring(src, lines[i + 1]);
    if (doc) extra.doc = doc;
    const start = decorators[0]?.start ?? line.start;
    const prefix = decorators.map((d) => src.slice(d.start, d.end)).map((d) => `${d.length > 60 ? `${d.split('(')[0]}(…)` : d} `).join('');
    items.push(src.item(isClass ? 'class' : owner ? 'method' : 'function', definition[1], prefix + src.slice(line.start, colon), start, lines[next - 1].end, extra));
    decorators = [];
    i = next;
  }
  return i;
}

function statement(src, line, head, owner, result) {
  if (/^(?:import|from)\s/.test(head)) { result.imports++; return; }
  const assigned = /^([\p{ID_Start}_][\p{ID_Continue}]*)\s*(:(?!=)|=(?!=))/u.exec(head);
  if (!assigned || ['else', 'try', 'finally', 'lambda'].includes(assigned[1])) return;
  if (owner) {
    const typed = assigned[2] === ':';
    owner.fields.push(src.slice(line.start, typed ? advance(src, line.start, (c) => c === '=') : line.end, 50));
  } else if (/^_*[A-Z][A-Z\d_]*$/.test(assigned[1])) result.constants.push({ name: assigned[1], line: src.lineAt(line.start) });
}

function docstring(src, line) {
  if (!line) return '';
  const string = src.stringAt.get(line.start);
  return string?.plain && !/^[bf]/i.test(src.text[string.start]) ? docLine(src.text.slice(string.from, string.to)) : '';
}
