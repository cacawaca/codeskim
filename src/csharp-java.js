const TYPE = /^(?:[\w-]+\s+)*?(class|struct|interface|@interface|enum|record(?:\s+(?:struct|class)(?=\s+\w))?)\s+(@?[\p{ID_Start}_][\p{ID_Continue}]*)/u;
const MODIFIERS = new Set(['public', 'private', 'protected', 'internal', 'static', 'sealed', 'abstract', 'partial', 'readonly', 'ref', 'unsafe', 'new', 'file',
  'virtual', 'override', 'async', 'extern', 'required', 'const', 'volatile', 'event', 'final', 'default', 'synchronized', 'native', 'transient', 'strictfp', 'fixed']);
const CONTROL = /^(?:if|for|foreach|while|do|switch|using|lock|try|return|await|throw|else|catch|finally|new|yield|fixed|checked|unchecked|var|goto|break|continue)\b/;
const QUIET = /^@(?:Override|SuppressWarnings|Deprecated|Nullable|NonNull|NotNull|FunctionalInterface|SafeVarargs)\b/;

export function outlineCsharpJava(src) {
  const result = { imports: 0, constants: [], items: [] };
  members(src, 0, src.code.length, result.items, null, result);
  return result;
}

function members(src, from, to, items, owner, result) {
  const { code } = src;
  for (let i = from; (i = src.skipSpace(i, to)) < to;) {
    if (code[i] === ';' || code[i] === '}') { i++; continue; }
    const start = i;
    const { at: head, text: attributes } = skipAttributes(src, i);
    const { stop, opens } = readHeader(src, head, to);
    const raw = code.slice(head, stop);
    const header = flatten(src, head, stop);
    const add = (kind, name, end, extra) => {
      const doc = src.docAbove(start, false);
      items.push(src.item(kind, name, attributes + src.slice(head, stop), start, end, { ...(doc && { doc }), ...extra }));
    };
    const kind = TYPE.exec(header.split(/\bwhere\b/)[0]);
    const keyword = src.word(head);

    if (keyword === 'using' || keyword === 'import' || /^global\s+using\b/.test(raw)) {
      result.imports++;
      i = afterStatement(src, stop, to);
    } else if (keyword === 'namespace' && opens === '{') {
      const end = src.jump(stop);
      members(src, stop + 1, end - 1, items, null, result);
      i = end;
    } else if (keyword === 'namespace' || keyword === 'package') i = afterStatement(src, stop, to);
    else if (kind) {
      const end = opens === '{' ? src.jump(stop) : afterStatement(src, stop, to);
      const extra = { fields: [], children: [] };
      if (opens === '{') {
        let bodyStart = stop + 1;
        if (kind[1] === 'enum') bodyStart = enumValues(src, bodyStart, end - 1, extra.fields);
        members(src, bodyStart, end - 1, extra.children, { name: kind[2], fields: extra.fields }, result);
      }
      if (!extra.fields.length) delete extra.fields;
      add(kind[1].replace('@', '').split(/\s/)[0], kind[2], end, extra);
      i = end;
    } else if (src.lang === 'csharp' && /\bdelegate\b/.test(header) && opens === ';') {
      add('type', /([\w@]+)\s*\(/.exec(header)?.[1] ?? 'delegate', stop + 1);
      i = stop + 1;
    } else {
      const end = opens === '{' ? memberEnd(src, stop, to) : afterStatement(src, stop, to);
      const method = findMethod(header);
      if (method && opens !== '=' && isMethod(header, method, owner)) add(owner ? 'method' : 'function', method.name, end);
      else if (owner && header && !(opens === '{' && /^(?:static)?$/.test(header)) && !/\bserialVersionUID\b/.test(header)) {
        const field = src.slice(head, stop, 80).replace(/^(?:(?:public|private|protected|internal|final|readonly|virtual|override|required|volatile|transient)\s+)+/, '');
        owner.fields.push(field);
      }
      i = end;
    }
    if (i <= start) i = start + 1;
  }
}

// [Attribute(...)] and @Annotation(...). Returns the ones worth showing.
function skipAttributes(src, i) {
  const { code } = src;
  let text = '';
  for (;;) {
    const start = i;
    if (code[i] === '[' && src.lang === 'csharp') i = src.jump(i);
    else if (code[i] === '@' && src.lang === 'java' && src.word(i) !== '@interface') {
      i += src.word(i).length;
      while (code[i] === '.') i += 1 + src.word(i + 1).length;
      const open = src.skipSpace(i);
      if (code[open] === '(') i = src.jump(open);
    } else return { at: i, text };
    const attribute = src.slice(start, i);
    if (!QUIET.test(attribute) && !/^\[(?:assembly|module):/.test(attribute)) text += attribute.length > 60 ? `${attribute.split('(')[0]}(…)${attribute[0] === '[' ? ']' : ''} ` : `${attribute} `;
    i = src.skipSpace(i);
  }
}

// Reads up to the `{`, `;`, `=` or `=>` that ends a declaration header.
function readHeader(src, i, to) {
  const { code } = src;
  while (i < to) {
    const c = code[i];
    if (c === '(' || c === '[') i = src.jump(i);
    else if (c === '<') i = src.skipAngles(i) || i + 1;
    else if (c === '=' && code[i + 1] === '>') return { stop: i, opens: '=>' };
    else if (c === '=' && (code[i + 1] === '=' || /operator\s*[!<>=]$/.test(code.slice(Math.max(0, i - 12), i)))) i += 2;
    else if (c === '{' || c === ';' || c === '=' || c === '}') return { stop: i, opens: c };
    else i++;
  }
  return { stop: to, opens: '' };
}

// The header without annotations, type arguments and the content of parentheses.
function flatten(src, from, to) {
  const { code } = src;
  let out = '';
  for (let i = from; i < to;) {
    const c = code[i];
    if (c === '(') { out += '()'; i = src.jump(i); } else if (c === '[') { out += '[]'; i = src.jump(i); } else if (c === '<' && src.skipAngles(i)) i = src.skipAngles(i);
    else if (c === '@' && src.lang === 'java' && src.word(i) !== '@interface') {
      i += src.word(i).length;
      if (code[src.skipSpace(i)] === '(') i = src.jump(src.skipSpace(i));
    } else { out += c; i++; }
  }
  return out.replace(/\s+/g, ' ').trim();
}

// The method name and the text before it.
function findMethod(header) {
  const operator = /\boperator(?!\p{ID_Continue})\s*(\S+?)\s*\(\)/u.exec(header);
  if (operator) return { name: `operator ${operator[1]}`, before: header.slice(0, operator.index) };
  const names = [...header.matchAll(/([~\p{ID_Continue}@.]+)\s*\(\)/gu)];
  const match = names[names.length > 1 && MODIFIERS.has(names[0][1]) ? 1 : 0]; // `static (int, int) Name()` returns a tuple
  return match ? { name: match[1], before: header.slice(0, match.index) } : null;
}

function isMethod(header, { name, before }, owner) {
  if (CONTROL.test(header)) return false;
  if (owner && name.replace('~', '') === owner.name) return true; // constructor
  const words = before.split(' ').filter((word) => word && !MODIFIERS.has(word));
  return words.length > 0 && !/[=.,(]\s*$/.test(before); // a return type is required
}

function memberEnd(src, open, to) {
  const end = src.jump(open);
  const next = src.skipSpace(end, to);
  return src.code[next] === '=' ? afterStatement(src, next, to) : end; // int X { get; } = 5;
}

function afterStatement(src, i, to) {
  while (i < to && src.code[i] !== ';') i = /[([{]/.test(src.code[i]) ? src.jump(i) : i + 1;
  return Math.min(i + 1, to);
}

// Adds enum constants to `values` and returns where ordinary members start (Java allows them after `;`).
function enumValues(src, from, to, values) {
  const { code } = src;
  let start = from;
  for (let i = from; i <= to; i++) {
    if (i < to && /[([{]/.test(code[i])) { i = src.jump(i) - 1; continue; }
    if (i < to && code[i] !== ',' && code[i] !== ';') continue;
    const at = skipAttributes(src, src.skipSpace(start, i)).at;
    const value = at < i ? src.slice(at, i, 60).replace(/ ?\{.*$/, '') : '';
    if (value) values.push(value);
    start = i + 1;
    if (code[i] === ';') return start;
  }
  return to;
}
