import { test } from 'node:test';
import assert from 'node:assert/strict';
import { langOf, lineFinder, scan } from '../src/scanner.js';

// The invariants every tool relies on, plus the list of string literals found.
function literals(text, lang) {
  const { code, comments, strings } = scan(text, lang);
  assert.equal(code.length, text.length);
  assert.equal(code.replace(/[^\n]/g, ''), text.replace(/[^\n]/g, ''), 'line breaks move');
  for (const { start, end } of comments) assert.equal(code.slice(start, end).trim(), '');
  return strings.map(({ start, end }) => text.slice(start, end));
}

test('js: regex or division', () => {
  assert.deepEqual(literals('a = b / c / d; e = /[/"]\\/"/g; f(x) / 2 / "s"', 'jsx'), ['/[/"]\\/"/', '"s"']);
  assert.deepEqual(literals('if (x) /"/.test(y); x++ / 2; arr[0] / 1 / 2; return /\'/', 'jsx'), ['/"/', "/'/"]);
  assert.deepEqual(literals('const o = {} / 1 / 2; function f() {} /"/.exec(s)', 'jsx'), ['/"/']);
  assert.deepEqual(literals('total! / count / "a"', 'ts'), ['"a"']);
  assert.deepEqual(literals('for await (const x of y) /"/.test(x)', 'jsx'), ['/"/']);
  assert.deepEqual(literals('a.return / 2 / "x"', 'jsx'), ['"x"']);
});

test('js: nested templates and comments inside them', () => {
  const text = '`a ${b ? `}${"}"}` : c /* } */} "not a string" ` + "z"';
  assert.deepEqual(literals(text, 'jsx'), [text.slice(0, -6), '`}${"}"}`', '"}"', '"z"']);
  const { code } = scan('x = `{ ${ {a: 1} } }`', 'jsx');
  assert.equal(code.match(/\{/g).length, 1, 'only real braces stay');
  assert.deepEqual(literals('`\\${"a"}` + "b"', 'jsx'), ['`\\${"a"}`', '"b"']);
});

test('js: JSX text is not code', () => {
  assert.deepEqual(literals('return <p title="it\'s">Don\'t /* no */ {name + "x"} // text</p>; "end"', 'jsx'), ['"it\'s"', '"x"', '"end"']);
  assert.equal(scan('<a>it\'s // text</a>', 'jsx').comments.length, 0);
  assert.deepEqual(literals('const a = <><Foo.Bar x={<b>{"1"}</b>} {...p} /> \' </>; "2"', 'tsx'), ['"1"', '"2"']);
  assert.deepEqual(literals('const f = <T,>(x: T) => "a"; const g = <T extends U>(x: T) => \'b\'', 'tsx'), ['"a"', "'b'"]);
  assert.deepEqual(literals('if (a < b && c > d) x = "a"', 'jsx'), ['"a"']);
});

test('python: prefixes, triple quotes and f-strings', () => {
  assert.deepEqual(literals('x = r"\\" # "', 'python'), ['r"\\" # "']);
  assert.deepEqual(literals('a = """x "y" # no\n""" + b\'c\' # it\'s', 'python'), ['"""x "y" # no\n"""', "b'c'"]);
  assert.deepEqual(literals('f"{x["a"]:>{w}} {{no}} {y!r}" "b"', 'python'), ['f"{x["a"]:>{w}} {{no}} {y!r}"', '"a"', '"b"']);
  assert.deepEqual(literals('f"\\N{BULLET} {a}" "b"', 'python'), ['f"\\N{BULLET} {a}"', '"b"']);
  assert.match(scan('f"{name:>10} text"', 'python').code, /^f"\(name +\) +"$/);
});

test('c#: verbatim, interpolated and raw strings', () => {
  assert.deepEqual(literals('a = @"c:\\"; b = "x";', 'csharp'), ['@"c:\\"', '"x"']);
  assert.deepEqual(literals('a = @"say ""hi"""; b = \'"\'; c = \'\\\'\';', 'csharp'), ['@"say ""hi"""', "'\"'", "'\\''"]);
  assert.deepEqual(literals('$"{(a ? "}" : d["k"]),-5:N2} {{x}}"', 'csharp'), ['$"{(a ? "}" : d["k"]),-5:N2} {{x}}"', '"}"', '"k"']);
  assert.deepEqual(literals('$$"""{"a": {{b}} "" }""" + "c"', 'csharp'), ['$$"""{"a": {{b}} "" }"""', '"c"']);
  assert.deepEqual(literals('#region Don\'t\nx = "a";', 'csharp'), ['"a"']);
});

test('rust: lifetimes, chars, raw strings, nested comments', () => {
  assert.deepEqual(literals("fn f<'a>(x: &'a str) { let c = 'x'; let q = '\\''; }", 'rust'), ["'x'", "'\\''"]);
  assert.deepEqual(literals('r#"a "b" "# /* /* " */ " */ b"c"', 'rust'), ['r#"a "b" "#', 'b"c"']);
});

test('java, go and others', () => {
  assert.deepEqual(literals('s = """\n "a" \\""" b\n""" + \'"\' + "c";', 'java'), ['"""\n "a" \\""" b\n"""', "'\"'", '"c"']);
  assert.deepEqual(literals('a := `x\\` + "b" + \'"\'', 'go'), ['`x\\`', '"b"', "'\"'"]);
  assert.deepEqual(literals('val s = "${m["k"]}" + "b"', 'kotlin'), ['"${m["k"]}"', '"k"', '"b"']);
  assert.equal(scan('echo $# "${x#y}" # real', 'shell').comments.length, 1);
});

test('unterminated input never throws or changes the length', () => {
  for (const lang of ['jsx', 'tsx', 'python', 'csharp', 'java', 'go', 'rust', 'php', 'ruby', 'html']) {
    for (const text of ['"', "'", '`${', '`${`', '/*', '/', '<a', '<a b={', 'f"{x', 'f"{x:{', '$"{a:', '$$"""{{', 'r#"', '\\', '"\\', '"""', '<!--', '{}}}', '']) literals(text, lang);
  }
});

test('helpers', () => {
  assert.equal(langOf('a\\b\\C.TSX'), 'tsx');
  assert.equal(langOf('Makefile'), null);
  const lineAt = lineFinder('a\r\nb\n\nc');
  assert.deepEqual([0, 2, 3, 5, 6].map(lineAt), [1, 1, 2, 3, 4]);
});
