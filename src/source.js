import { lineFinder, scan } from './scanner.js';

const PAIRS = { ')': '(', ']': '[', '}': '{' };
const WORD = /[\p{ID_Start}$_@][\p{ID_Continue}$]*/uy;
const MAX_SIGNATURE = 200;
const MAX_DOC = 110;

// Scanned source with the small helpers every language parser needs. Offsets are the same in `text`, `code` and `clean`.
export class Source {
  constructor(text, lang) {
    const { code, comments, strings } = scan(text, lang);
    this.text = text;
    this.lang = lang;
    this.code = code;
    this.comments = comments;
    this.lineAt = lineFinder(text);
    this.stringEnd = new Map(strings.map((s) => [s.start, s.end]));
    this.stringEnds = new Set(strings.map((s) => s.end));
    this.stringAt = new Map(strings.map((s) => [s.start, s]));
    this.commentByEnd = new Map(comments.map((c) => [c.end, c]));
    this.pairs = matchBrackets(code);
    this.clean = withoutComments(text, comments);
  }

  skipSpace(i, to = this.code.length) {
    while (i < to && this.code[i].trim() === '') i++;
    return i;
  }

  word(i) {
    WORD.lastIndex = i;
    return WORD.exec(this.code)?.[0] ?? '';
  }

  // Index just after the bracket that closes the one at `i`.
  jump(i) {
    return (this.pairs.get(i) ?? this.code.length - 1) + 1;
  }

  // Index after `<...>` opened at `i`, or 0 when it is not a type argument list.
  skipAngles(i) {
    const { code } = this;
    for (let depth = 0; i < code.length;) {
      const c = code[i];
      if (this.stringEnd.has(i)) { i = this.stringEnd.get(i); continue; }
      if (c === '<') depth++;
      else if (c === '>' && !/[=-]/.test(code[i - 1])) { if (!--depth) return i + 1; } else if (c === '(' || c === '[' || (c === '{' && (this.lang === 'ts' || this.lang === 'tsx'))) { i = this.jump(i); continue; } else if (c === '{' || c === ';' || c === ')' || c === '}') return 0;
      i++;
    }
    return 0;
  }

  // Source text on one line, without comments.
  slice(from, to, max = MAX_SIGNATURE) {
    const text = this.clean.slice(from, to).replace(/\s+/g, ' ').replace(/([([]) /g, '$1').replace(/,? ([)\]])/g, '$1').replace(/, \}/g, ' }').trim();
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  }

  item(kind, name, signature, start, end, extra) {
    const item = { kind, name, signature, line: this.lineAt(start), endLine: this.lineAt(Math.max(start, end - 1)) };
    return Object.assign(item, extra);
  }

  // First sentence of the comment directly above `start`. `plain` also accepts `//` comments.
  docAbove(start, plain) {
    const { text } = this;
    let lines = '';
    for (let at = start; ;) {
      let end = at;
      while (end > 0 && text[end - 1].trim() === '') end--;
      const comment = this.commentByEnd.get(end);
      if (!comment || text.slice(end, at).split('\n').length > 2) break;
      if (text.slice(text.lastIndexOf('\n', comment.start - 1) + 1, comment.start).trim()) break; // belongs to code on its line
      const body = text.slice(comment.start, comment.end);
      if (comment.kind === 'block') {
        if (!lines && body.startsWith('/**')) return docLine(body);
        break;
      }
      if (comment.kind !== 'line' || !(body.startsWith('///') || plain)) break;
      lines = `${body}\n${lines}`;
      at = comment.start;
    }
    return docLine(lines);
  }
}

function matchBrackets(code) {
  const pairs = new Map();
  const stack = [];
  const bracket = /[()[\]{}]/g;
  for (let m; (m = bracket.exec(code));) {
    const open = PAIRS[m[0]];
    if (!open) { stack.push(m.index); continue; }
    let at = stack.length - 1;
    while (at >= 0 && code[stack[at]] !== open) at--;
    if (at < 0) continue;
    pairs.set(stack[at], m.index);
    stack.length = at;
  }
  return pairs;
}

function withoutComments(text, comments) {
  const parts = [];
  let from = 0;
  for (const { start, end } of comments) {
    parts.push(text.slice(from, start), text.slice(start, end).replace(/[^\r\n]/g, ' '));
    from = end;
  }
  parts.push(text.slice(from));
  return parts.join('');
}

const NOT_DOC = /copyright|licen[sc]e|spdx|eslint|prettier-ignore|@ts-|istanbul|c8 ignore|nolint|^go:|^region|^#|^@\w|^[^\p{L}\p{N}<`"'([{]*$/iu;

// First sentence of a comment or docstring, shortened.
export function docLine(comment) {
  let doc = '';
  for (const raw of comment.split('\n')) {
    const line = raw.replace(/^\s*(?:\/\*+!?|\*+(?!\/)|\/\/[/!]*|#+)?/, '').replace(/\*+\/\s*$/, '')
      .replace(/<\/?(?:summary|para|remarks)>/g, '').replace(/<see(?:also)? (?:cref|langword)="(?:\w:)?([^"]*)"\s*\/>/g, '$1').trim();
    if (!line && !doc) continue;
    if (!line || line.startsWith('@')) break;
    if (!doc && NOT_DOC.test(line)) return '';
    doc += (doc && ' ') + line;
    if (doc.length > MAX_DOC || /[.!?:。]$/.test(line)) break;
  }
  const sentence = /^.{15,}?[.!?。](?=\s|$)/u.exec(doc)?.[0] ?? doc;
  if (sentence.length < 8) return '';
  return sentence.length > MAX_DOC ? `${sentence.slice(0, MAX_DOC - 1).trimEnd()}…` : sentence;
}
