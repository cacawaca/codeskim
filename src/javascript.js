import { docLine } from './source.js';

const MODIFIERS = new Set(['public', 'private', 'protected', 'static', 'readonly', 'abstract', 'override', 'async', 'accessor', 'declare', 'get', 'set']);
const TYPE_OPERATORS = new Set(['is', 'extends', 'keyof', 'typeof', 'infer', 'readonly', 'asserts', 'unique', 'new', 'abstract']);
const CONTINUES_LINE = new Set(['in', 'of', 'instanceof', 'extends', 'as', 'satisfies', 'from', 'implements']);

export function outlineJs(src) {
  const result = { imports: 0, constants: [], items: [] };
  new JsParser(src, result).statements(0, src.code.length, result.items);
  const first = src.comments[0];
  if (first && !src.code.slice(0, first.start).trim() && src.text.startsWith('/**', first.start)) {
    const doc = docLine(src.text.slice(first.start, first.end));
    if (doc && doc !== result.items[0]?.doc) result.doc = doc;
  }
  return result;
}

class JsParser {
  constructor(src, result) {
    this.src = src;
    this.code = src.code;
    this.result = result;
  }

  statements(from, to, items) {
    let i = from;
    while ((i = this.src.skipSpace(i, to)) < to) {
      if (this.code[i] === ';' || this.code[i] === '}') { i++; continue; }
      const next = this.statement(i, to, items);
      i = next > i ? next : i + 1;
    }
  }

  statement(start, to, items) {
    const { src, code } = this;
    const { at: head, text: decorators } = this.decorators(start);
    let p = head;
    let exported = false;
    let word = src.word(p);
    for (; ['export', 'default', 'declare', 'async', 'abstract'].includes(word); word = src.word(p)) {
      const next = src.skipSpace(p + word.length, to);
      if (word === 'async' && src.word(next) !== 'function') break;
      if (word !== 'export' && word !== 'default' && !exported && !src.word(next)) break;
      exported ||= word === 'export';
      p = next;
    }
    const add = (kind, name, signature, end, extra) => {
      const doc = src.docAbove(start, true);
      items.push(src.item(kind, name, `${decorators}${signature}`, start, end, { ...(doc && { doc }), ...(exported && { exported }), ...extra }));
      return end;
    };
    const after = src.skipSpace(p + word.length, to);
    const nextWord = src.word(after);

    if (word === 'import' && code[after] !== '(' && code[after] !== '.') { this.result.imports++; return this.statementEnd(p, to); }
    if (word === 'function') {
      const fn = this.callable(p, to);
      if (fn) return add('function', fn.name || 'default', src.slice(head, fn.signatureEnd), fn.end);
    }
    if (word === 'class') return this.classItem(p, head, to, add);
    if (word === 'interface' && nextWord) {
      const open = this.findBody(after, to);
      const end = src.jump(open);
      return add('interface', nextWord, src.slice(head, open), end, { fields: this.typeMembers(open + 1, end - 1) });
    }
    if (word === 'enum' || (word === 'const' && nextWord === 'enum')) {
      const open = this.findBody(after, to);
      const end = src.jump(open);
      return add('enum', src.word(src.skipSpace(word === 'enum' ? after : after + 4)), src.slice(head, open), end, { fields: this.list(open + 1, end - 1) });
    }
    if (word === 'type' && nextWord && /^\s*[<=]/.test(code.slice(after + nextWord.length, after + nextWord.length + 20))) {
      let end = src.skipSpace(after + nextWord.length, to);
      if (code[end] === '<') end = src.skipSpace(src.skipAngles(end) || end, to);
      end = this.skipType(end + 1, to);
      return add('type', nextWord, src.slice(head, end), code[end] === ';' ? end + 1 : end);
    }
    if ((word === 'namespace' || word === 'module' || word === 'global') && (nextWord || src.stringEnd.has(after) || word === 'global')) {
      const open = code.indexOf('{', p);
      if (open > 0 && /^[\w$.\s"'`]*$/.test(code.slice(p, open))) {
        const children = [];
        const end = src.jump(open);
        this.statements(open + 1, end - 1, children);
        return add('namespace', nextWord || word, src.slice(head, open), end, { children });
      }
    }
    if (word === 'const' || word === 'let' || word === 'var') return this.variable(p, after, head, to, exported, add);
    if (exported && word !== 'function') return this.exportStatement(p, head, to, add);
    return this.expression(p, head, to, items, add);
  }

  variable(p, nameAt, head, to, exported, add) {
    const { src, code } = this;
    const name = src.word(nameAt);
    let declared = nameAt + name.length; // end of the name and type
    let i = src.skipSpace(declared, to);
    if (code[i] === '!') i = src.skipSpace(i + 1, to);
    if (code[i] === ':') i = src.skipSpace(declared = this.skipType(i + 1, to), to);
    if (name && code[i] === '=') {
      const init = src.skipSpace(i + 1, to);
      if (src.word(init) === 'class') return this.classItem(init, head, to, add, name);
      const fn = this.callable(init, to) ?? this.wrapped(init, to);
      if (fn) return add('function', name, src.slice(head, fn.signatureEnd), this.statementEnd(fn.end, to));
    }
    const end = this.statementEnd(code[i] === '=' ? i : declared, to);
    if (name && (exported || /^[A-Z][A-Z\d_]+$/.test(name))) this.result.constants.push({ name, line: src.lineAt(nameAt) });
    return end;
  }

  exportStatement(p, head, to, add) {
    const { src, code } = this;
    const fn = this.callable(p, to) ?? this.wrapped(p, to);
    if (fn) return add('function', 'default', src.slice(head, fn.signatureEnd), this.statementEnd(fn.end, to));
    const end = this.statementEnd(p, to);
    const object = code[p] === '{' && /^export\s+default/.test(code.slice(head, p));
    return add('export', object ? 'default' : 'export', src.slice(head, end, object ? 120 : 200).replace(/;$/, ''), end);
  }

  // CommonJS exports, prototype methods and the function wrappers around old modules.
  expression(p, head, to, items, add) {
    const { src, code } = this;
    const target = /[\w$]+(?:\s*\.\s*[\w$]+)+\s*=(?![=>])/y;
    target.lastIndex = p;
    const match = target.exec(code);
    if (match) {
      const init = src.skipSpace(p + match[0].length, to);
      const name = match[0].slice(0, -1).replace(/\s/g, '');
      if (src.word(init) === 'class') return this.classItem(init, head, to, add, name);
      const fn = this.callable(init, to);
      if (fn) return add('function', name, src.slice(head, fn.signatureEnd), this.statementEnd(fn.end, to));
      const end = this.statementEnd(init, to);
      if (name === 'module.exports') return add('export', name, src.slice(head, end).replace(/;$/, ''), end);
      return end;
    }
    const wrapper = /[!+;(]\s*(?:async\s+)?(?=function\b|\()/y;
    wrapper.lastIndex = p;
    const open = wrapper.exec(code);
    const fn = open && this.callable(p + open[0].length, to);
    if (fn && code[fn.bodyStart] === '{') {
      this.statements(fn.bodyStart + 1, src.jump(fn.bodyStart) - 1, items);
      return this.statementEnd(fn.end, to);
    }
    return this.statementEnd(p, to);
  }

  classItem(p, head, to, add, givenName) {
    const { src } = this;
    const at = src.skipSpace(p + 5, to);
    const word = src.word(at);
    const open = this.findBody(at, to);
    const end = src.jump(open);
    const { fields, children } = this.classMembers(open + 1, end - 1);
    const name = givenName ?? (word && word !== 'extends' && word !== 'implements' ? word : 'default');
    return add('class', name, src.slice(head, open), end, { ...(fields.length && { fields }), children });
  }

  classMembers(from, to) {
    const { src, code } = this;
    const fields = [];
    const children = [];
    let i = from;
    while ((i = src.skipSpace(i, to)) < to) {
      const start = i;
      const { at: head, text: decorators } = this.decorators(start);
      let p = head;
      for (let word = src.word(p); MODIFIERS.has(word); word = src.word(p)) {
        const next = src.skipSpace(p + word.length, to);
        if (/[(=;:?!<}]/.test(code[next] ?? '}')) break;
        p = next;
        if (word === 'static' && code[p] === '{') break;
      }
      if (code[p] === '{') { i = src.jump(p); continue; }
      if (code[p] === '*') p = src.skipSpace(p + 1, to);
      const nameEnd = this.memberName(p);
      if (!nameEnd) { i = Math.max(start, p) + 1; continue; }
      const name = src.slice(p, nameEnd);
      const add = (signatureEnd, end) => {
        const doc = src.docAbove(start, true);
        children.push(src.item('method', name, `${decorators}${src.slice(head, signatureEnd)}`, start, end, doc && { doc }));
        i = end;
      };
      p = src.skipSpace(nameEnd, to);
      if (code[p] === '?' || code[p] === '!') p = src.skipSpace(p + 1, to);
      const params = code[p] === '<' ? src.skipSpace(src.skipAngles(p) || p, to) : p;
      if (code[params] === '(') {
        const fn = this.afterParams(params, to);
        add(fn.signatureEnd, fn.end);
        continue;
      }
      const typeEnd = code[p] === ':' ? this.skipType(p + 1, to) : nameEnd;
      p = src.skipSpace(code[p] === ':' ? typeEnd : p, to);
      const fn = code[p] === '=' && this.callable(src.skipSpace(p + 1, to), to);
      if (fn) { add(fn.signatureEnd, this.statementEnd(fn.end, to)); continue; }
      fields.push(`${decorators}${src.slice(head, typeEnd, 80)}`);
      i = Math.max(this.statementEnd(code[p] === '=' ? p : typeEnd, to), start + 1);
    }
    return { fields, children };
  }

  memberName(p) {
    const { src, code } = this;
    if (code[p] === '[') return src.jump(p);
    if (src.stringEnd.has(p)) return src.stringEnd.get(p);
    if (code[p] === '#') return p + 1 + src.word(p + 1).length;
    const name = src.word(p) || /^\d+/.exec(code.slice(p, p + 20))?.[0];
    return name ? p + name.length : 0;
  }

  // Members of an interface, each as one string.
  typeMembers(from, to) {
    const members = [];
    for (let i = from; (i = this.src.skipSpace(i, to)) < to;) {
      if (this.code[i] === ';' || this.code[i] === ',') { i++; continue; }
      const end = Math.max(this.typeMemberEnd(i, to), i + 1);
      members.push(this.src.slice(i, end, 100));
      i = end;
    }
    return members;
  }

  typeMemberEnd(i, to) {
    const { src, code } = this;
    while (i < to && code[i] !== ':' && code[i] !== ';' && code[i] !== ',' && code[i] !== '\n') i = code[i] === '(' || code[i] === '[' ? src.jump(i) : code[i] === '<' ? src.skipAngles(i) || i + 1 : i + 1;
    return code[i] === ':' ? Math.min(this.skipType(i + 1, to), to) : i;
  }

  // Entries separated by commas (enum members).
  list(from, to) {
    const { src, code } = this;
    const entries = [];
    let start = from;
    for (let i = from; i <= to; i++) {
      if (i < to && src.stringEnd.has(i)) { i = src.stringEnd.get(i) - 1; continue; }
      if (i < to && /[([{]/.test(code[i])) { i = src.jump(i) - 1; continue; }
      if (i < to && code[i] !== ',') continue;
      const entry = src.slice(start, i, 60);
      if (entry) entries.push(entry);
      start = i + 1;
    }
    return entries;
  }

  decorators(i) {
    const { src, code } = this;
    let text = '';
    while (code[i] === '@') {
      const start = i;
      i += src.word(i).length;
      while (code[i] === '.') i += 1 + src.word(i + 1).length;
      if (code[i] === '(') i = src.jump(i);
      const decorator = src.slice(start, i);
      text += decorator.length > 60 ? `${decorator.split('(')[0]}(…) ` : `${decorator} `;
      i = src.skipSpace(i);
    }
    return { at: i, text };
  }

  // The `{` that starts a class or interface body.
  findBody(i, to) {
    const { src, code } = this;
    while (i < to && code[i] !== '{') i = code[i] === '(' || code[i] === '[' ? src.jump(i) : code[i] === '<' ? src.skipAngles(i) || i + 1 : i + 1;
    return i;
  }

  // A function or arrow function that starts exactly at `i`.
  callable(i, to) {
    const { src, code } = this;
    let p = i;
    if (src.word(p) === 'async') {
      const next = src.skipSpace(p + 5, to);
      if (code.slice(next, next + 2) !== '=>') p = next;
    }
    let name = '';
    if (src.word(p) === 'function') {
      p = src.skipSpace(p + 8, to);
      if (code[p] === '*') p = src.skipSpace(p + 1, to);
      name = src.word(p);
      p = src.skipSpace(p + name.length, to);
      if (code[p] === '<') p = src.skipSpace(src.skipAngles(p) || p, to);
      return code[p] === '(' ? { name, ...this.afterParams(p, to) } : null;
    }
    if (code[p] === '<') p = src.skipSpace(src.skipAngles(p) || p, to);
    const single = src.word(p);
    let q = code[p] === '(' ? src.jump(p) : single ? p + single.length : 0;
    if (!q) return null;
    q = src.skipSpace(q, to);
    if (code[p] === '(' && code[q] === ':') q = src.skipSpace(this.skipType(q + 1, to, true), to);
    if (code[q] !== '=' || code[q + 1] !== '>') return null;
    const bodyStart = src.skipSpace(q + 2, to);
    return { name, signatureEnd: q + 2, bodyStart, end: code[bodyStart] === '{' ? src.jump(bodyStart) : this.statementEnd(bodyStart, to) };
  }

  // memo(({ a }) => ...), forwardRef(function Button(props, ref) { ... }), debounce(async (x) => ...)
  wrapped(i, to) {
    const { src, code } = this;
    const call = /[\w$.]+/y;
    call.lastIndex = i;
    const name = call.exec(code)?.[0];
    if (!name || src.word(i) === 'function') return null;
    let p = i + name.length;
    if (code[p] === '<') p = src.skipAngles(p) || p;
    if (code[p] !== '(') return null;
    const fn = this.callable(src.skipSpace(p + 1, to), to);
    return fn && { ...fn, end: src.jump(p) };
  }

  afterParams(open, to) {
    const { src, code } = this;
    const close = src.jump(open);
    let p = src.skipSpace(close, to);
    let signatureEnd = close;
    if (code[p] === ':') {
      signatureEnd = this.skipType(p + 1, to);
      p = src.skipSpace(signatureEnd, to);
    }
    if (code[p] === '{') return { signatureEnd, bodyStart: p, end: src.jump(p) };
    return { signatureEnd, bodyStart: -1, end: code[p] === ';' ? p + 1 : signatureEnd }; // an overload or abstract method
  }

  // Index after the type that starts at `i`. `arrow`: the type is followed by the `=>` of an arrow function.
  skipType(i, to, arrow = false) {
    const { src, code } = this;
    let operand = true; // a type is expected next
    let end = i;
    while (i < to) {
      const at = src.skipSpace(i, to);
      if (at >= to) break;
      const c = code[at];
      const word = src.word(at);
      const joins = c === '|' || c === '&' || c === '.' || (c === '=' && code[at + 1] === '>') || c === '?' || (c === ':' && !operand);
      if (!operand && !joins && code.slice(i, at).includes('\n') && word !== 'is' && word !== 'extends') break;
      if (src.stringEnd.has(at)) { i = src.stringEnd.get(at); operand = false; } else if (word) { i = at + word.length; operand = TYPE_OPERATORS.has(word); } else if (c === '{') {
        if (!operand) break;
        i = src.jump(at);
        operand = false;
      } else if (c === '(' || c === '[') { i = src.jump(at); operand = false; } else if (c === '<') { i = src.skipAngles(at) || at + 1; operand = i === at + 1 || code[src.skipSpace(i, to)] === '('; } else if (c === '=' && code[at + 1] === '>') {
        if (arrow) break;
        i = at + 2;
        operand = true;
      } else if (joins) { i = at + 1; operand = true; } else if (/[-\d]/.test(c)) { i = at + 1; operand = false; } else break;
      end = i;
    }
    return end;
  }

  // End of a statement, with a guess at automatic semicolon insertion.
  statementEnd(i, to) {
    const { src, code } = this;
    while (i < to) {
      const c = code[i];
      if (src.stringEnd.has(i)) { i = src.stringEnd.get(i); continue; }
      if (c === ';') return i + 1;
      if (c === '(' || c === '[' || c === '{') { i = src.jump(i); continue; }
      if (c === '}' || c === ')') return i;
      if (c === '\n' && this.lineEndsStatement(i, to)) return i;
      i++;
    }
    return Math.min(i, to);
  }

  lineEndsStatement(i, to) {
    const { src, code } = this;
    let before = i - 1;
    while (before >= 0 && code[before].trim() === '') before--;
    if (!src.stringEnds.has(before + 1) && /[=+\-*/%&|^<>?:,.(![{~]/.test(code[before] ?? ';') && !/\+\+|--/.test(code.slice(before - 1, before + 1))) return false;
    const next = src.skipSpace(i, to);
    if (next >= to) return true;
    const word = src.word(next);
    if (word) return !CONTINUES_LINE.has(word) && !/(?:^|[^\w$.])(?:extends|return|typeof|new|const|let|var|type|=>)$/.test(code.slice(Math.max(0, before - 9), before + 1));
    return /[#@"'{}\d]/.test(code[next]);
  }
}
