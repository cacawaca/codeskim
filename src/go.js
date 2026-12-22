export function outlineGo(src) {
  const { code } = src;
  const result = { imports: 0, constants: [], items: [] };
  for (let i = 0; (i = src.skipSpace(i)) < code.length;) {
    const word = src.word(i);
    const rest = src.skipSpace(i + word.length);
    if (word === 'func') i = func(src, i, rest, result.items);
    else if (word === 'type' || word === 'const' || word === 'var' || word === 'import') {
      const group = code[rest] === '(';
      const end = group ? src.jump(rest) : lineEnd(src, i);
      const specs = group ? specsIn(src, rest + 1, end - 1) : [[rest, end]];
      if (word === 'import') result.imports += specs.length;
      for (const [from, to] of specs) {
        if (word === 'type') type(src, group ? from : i, from, to, result.items);
        else if (word !== 'import') {
          for (const name of code.slice(from, to).split(/[=\n]/)[0].split(',').map((n) => n.trim().split(/\s/)[0])) {
            if (/^\p{Lu}/u.test(name)) result.constants.push({ name, line: src.lineAt(from) });
          }
        }
      }
      i = end;
    } else i = Math.max(lineEnd(src, i), i + 1);
  }
  return result;
}

function lineEnd(src, i, to = src.code.length) {
  while (i < to && src.code[i] !== '\n' && src.code[i] !== ';') {
    if (src.stringEnd.has(i)) i = src.stringEnd.get(i);
    else i = /[([{]/.test(src.code[i]) ? src.jump(i) : i + 1;
  }
  return Math.min(i, to);
}

function specsIn(src, from, to) {
  const specs = [];
  for (let i = from; (i = src.skipSpace(i, to)) < to;) {
    const end = lineEnd(src, i, to);
    if (end > i) specs.push([i, end]);
    i = Math.max(end, i + 1);
  }
  return specs;
}

function func(src, start, i, items) {
  const { code } = src;
  const method = code[i] === '(';
  if (method) i = src.skipSpace(src.jump(i));
  const name = src.word(i);
  if (!name) return lineEnd(src, start);
  while (i < code.length && code[i] !== '\n' && code[i] !== '{') {
    if (code[i] === '(' || code[i] === '[') { i = src.jump(i); continue; }
    const word = src.word(i);
    if (word) {
      i += word.length;
      const next = src.skipSpace(i);
      if ((word === 'struct' || word === 'interface') && code[next] === '{') i = src.jump(next);
    } else i++;
  }
  const end = code[i] === '{' ? src.jump(i) : i;
  const doc = src.docAbove(start, true);
  items.push(src.item(method ? 'method' : 'function', name, src.slice(start, i), start, end, doc && { doc }));
  return end;
}

function type(src, start, from, to, items) {
  const { code } = src;
  const name = src.word(from);
  if (!name) return;
  let i = src.skipSpace(from + name.length, to);
  if (code[i] === '[' && src.word(src.skipSpace(i + 1))) i = src.skipSpace(src.jump(i), to); // type parameters
  const kind = src.word(i);
  const open = src.skipSpace(i + kind.length, to);
  const doc = src.docAbove(start, true);
  const extra = { ...(doc && { doc }) };
  let signatureEnd = to;
  if ((kind === 'struct' || kind === 'interface') && code[open] === '{') {
    signatureEnd = open;
    extra.fields = specsIn(src, open + 1, src.jump(open) - 1).map(([a, b]) => src.slice(a, b, 100).replace(/ [`"].*$/, ''));
  }
  const signature = src.slice(start, signatureEnd);
  items.push(src.item(kind === 'interface' ? 'interface' : 'type', name, signature.startsWith('type ') ? signature : `type ${signature}`, start, to, extra));
}
