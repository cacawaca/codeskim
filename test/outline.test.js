import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countItems, estimateTokens, formatOutline, languageOf, outline } from '../src/index.js';

const lines = (text, language) => {
  const show = (item, depth) => [`${item.line}-${item.endLine} ${'  '.repeat(depth)}${item.signature}`, ...(item.children ?? []).flatMap((c) => show(c, depth + 1))];
  return outline(text, language).items.flatMap((item) => show(item, 0));
};

test('javascript: functions, classes, CommonJS, wrappers', () => {
  assert.deepEqual(lines(`
import a from 'a'
const skip = 1
export default async function run(x, { y = '){' } = {}) { function inner() {} }
const arrow = async (a) => ({ a })
const re = /}/
let bare

class A extends mixin({}) {
  #count = 0
  static x

  constructor () { super() }
  get size() { return 1 }
  handler = (e) => { }
  async *[Symbol.iterator]() {}
  static { boot() }
}
exports.parse = function (text) { return text }
Foo.prototype.bar = function bar() {}
module.exports = { run }
const Button = memo(forwardRef, 1), other = 2
export const Card = memo(({ a }) => a);
(function () { function inModuleWrapper() {} })()
if (x) { function no() {} }
`, 'jsx'), [
    "4-4 export default async function run(x, { y = '){' } = {})",
    '5-5 const arrow = async (a) =>',
    '9-18 class A extends mixin({})',
    '13-13   constructor ()',
    '14-14   get size()',
    '15-15   handler = (e) =>',
    '16-16   async *[Symbol.iterator]()',
    '19-19 exports.parse = function (text)',
    '20-20 Foo.prototype.bar = function bar()',
    '21-21 module.exports = { run }',
    '23-23 export const Card = memo(({ a }) =>',
    '24-24 function inModuleWrapper()',
  ]);
  assert.deepEqual(lines('!function () {\n  function inside(a) {}\n}();', 'jsx'), ['2-2 function inside(a)']);
});

test('typescript: overloads, return types with braces, interfaces, enums', () => {
  const text = `
export type Id = string
export type Shape = { a: { b: 1 } } | null;
export interface User<T = {}> extends Base { name: string; find(id: Id): { ok: boolean }
  tags?: string[] }
enum Color { Red = 'a,b', Blue }
export function load(id: Id): Promise<{ x: number }>
export function load(id: any): { x: number } { return x }
abstract class Repo<T extends { id: string }> implements I<T> {
  private readonly db!: Db
  abstract save(item: T): void
  isUser(x: unknown): x is User { return true }
  @Get(':id') one(@Param('id') id: string): (a: number) => void { return f }
}
declare module 'x' { export function y(): void }
const generic = <T,>(x: T): x is T => true
`;
  assert.deepEqual(lines(text, 'ts'), [
    '2-2 export type Id = string',
    '3-3 export type Shape = { a: { b: 1 } } | null',
    '4-5 export interface User<T = {}> extends Base',
    '6-6 enum Color',
    '7-7 export function load(id: Id): Promise<{ x: number }>',
    '8-8 export function load(id: any): { x: number }',
    '9-14 abstract class Repo<T extends { id: string }> implements I<T>',
    '11-11   abstract save(item: T): void',
    '12-12   isUser(x: unknown): x is User',
    "13-13   @Get(':id') one(@Param('id') id: string): (a: number) => void",
    "15-15 declare module 'x'",
    '15-15   export function y(): void',
    '16-16 const generic = <T,>(x: T): x is T =>',
  ]);
  const { items } = outline(text, 'ts');
  assert.deepEqual(items[2].fields, ['name: string', 'find(id: Id): { ok: boolean }', 'tags?: string[]']);
  assert.deepEqual(items[3].fields, ["Red = 'a,b'", 'Blue']);
  assert.deepEqual(items[6].fields, ['private readonly db!: Db']);
});

test('tsx: component with awkward text', () => {
  assert.deepEqual(lines("export function App() {\n  return <p>Don't {x} }</p>\n}\nfunction next() {}", 'tsx'), ['1-3 export function App()', '4-4 function next()']);
});

test('python', () => {
  const text = `"""Module doc. More."""
import os
LIMIT = 5
@cache
@app.get("/x")
async def f(a: dict[str, int] = {"a": 1}, *, b=lambda x: x) -> str:
    """First line
    continues. Second."""
    text = """
def not_a_function(): pass
"""
    def inner(): pass

class A(Base, metaclass=M):
    x: int = 1
    name = "n"
    if True:
        def m(self): return 1
    class B: pass
try:
    def g(): pass
except E: pass
`;
  assert.deepEqual(lines(text, 'python'), [
    '4-12 @cache @app.get("/x") async def f(a: dict[str, int] = {"a": 1}, *, b=lambda x: x) -> str',
    '14-19 class A(Base, metaclass=M)',
    '18-18   def m(self)',
    '19-19   class B',
    '21-21 def g()',
  ]);
  const result = outline(text, 'python');
  assert.equal(result.doc, 'Module doc. More.'); // sentences shorter than 15 characters are joined
  assert.equal(result.items[0].doc, 'First line continues.');
  assert.deepEqual(result.items[1].fields, ['x: int', 'name = "n"']);
  assert.deepEqual(result.constants, [{ name: 'LIMIT', line: 3 }]);
});

test('go', () => {
  const text = `package x
import (
	"fmt"
	"os"
)
// Server serves.
type Server struct {
	Addr string \`json:"addr"\`
}
type ( ID int; Fn func(a struct{ b int }) error )
func (s *Server) Run(ctx context.Context) (n int, err error) { return }
func Map[T any](x []T, f func(T) struct{}) interface{} {
	return "}"
}
const Max, min = 1, 2
`;
  assert.deepEqual(lines(text, 'go'), [
    '7-9 type Server struct', '10-10 type ID int', '10-10 type Fn func(a struct{ b int }) error',
    '11-11 func (s *Server) Run(ctx context.Context) (n int, err error)',
    '12-14 func Map[T any](x []T, f func(T) struct{}) interface{}',
  ]);
  const { imports, constants, items } = outline(text, 'go');
  assert.equal(imports, 2);
  assert.deepEqual(constants.map((c) => c.name), ['Max']);
  assert.deepEqual([items[0].doc, items[0].fields], ['Server serves.', ['Addr string']]);
});

test('c#', () => {
  const text = `using System;
namespace Shop;
/// <summary>An order that was paid.</summary>
public sealed record Order(int Id, string Name = "{") : IOrder { public decimal Total { get; init; } = 5m; }
public class Repo<T>(Db db) : Base<T>(db) where T : class, new()
{
    private readonly Dictionary<string, List<int>> _map = new() { ["a"] = new() };
    static Repo() { }
    [HttpGet("{id}")]
    public async Task<(T? item, int n)> Find(int id) => await db.Find(id) switch { _ => (null, 0) };
    public static (int a, string b) Pair<U>(U u) where U : struct { return (1, "}"); }
    static Button Button(string text) { return null; }
    public static bool operator ==(Repo<T> a, Repo<T> b) => true;
}
enum State { None = 0, [Obsolete("a, b")] Paid = 1 << 2 }
`;
  assert.deepEqual(lines(text, 'csharp'), [
    '4-4 public sealed record Order(int Id, string Name = "{") : IOrder',
    '5-14 public class Repo<T>(Db db) : Base<T>(db) where T : class, new()',
    '8-8   static Repo()',
    '9-10   [HttpGet("{id}")] public async Task<(T? item, int n)> Find(int id)',
    '11-11   public static (int a, string b) Pair<U>(U u) where U : struct',
    '12-12   static Button Button(string text)',
    '13-13   public static bool operator ==(Repo<T> a, Repo<T> b)',
    '15-15 enum State',
  ]);
  const { items } = outline(text, 'csharp');
  assert.equal(items[0].doc, 'An order that was paid.');
  assert.deepEqual(items[0].fields, ['decimal Total']);
  assert.deepEqual(items[2].fields, ['None = 0', 'Paid = 1 << 2']);
  assert.deepEqual(lines('var a = B.C(args);\na.Map("/", () => "x");\nif (a.X()) { a.Y(); }\nstatic int F(int a) { return a; }', 'csharp'), ['4-4 static int F(int a)']);
});

test('java', () => {
  const text = `package a;
import java.util.*;
/** Holds things for later use. */
@Entity
public class Box<T extends Comparable<T>> implements Iterable<T> {
  private static final long serialVersionUID = 1L;
  @Column(name = "x") private int[] xs = {1, 2};
  static { init(); }
  public Box(int n) throws IOException { }
  @Override public <R> Map<String, R> to(Function<? super T, R> f) { return null; }
  enum Kind { A("x") { void z() {} }, B; Kind() {} }
}
record P(int x, int y) {}
@interface Mark { String value() default ""; }
`;
  assert.deepEqual(lines(text, 'java'), [
    '4-12 @Entity public class Box<T extends Comparable<T>> implements Iterable<T>',
    '9-9   public Box(int n) throws IOException',
    '10-10   public <R> Map<String, R> to(Function<? super T, R> f)',
    '11-11   enum Kind',
    '11-11     Kind()',
    '13-13 record P(int x, int y)',
    '14-14 @interface Mark',
    '14-14   String value() default ""',
  ]);
  const { items } = outline(text, 'java');
  assert.equal(items[0].doc, 'Holds things for later use.');
  assert.deepEqual(items[0].fields, ['int[] xs']);
  assert.deepEqual(items[0].children[2].fields, ['A("x")', 'B']);
});

test('rust', () => {
  const text = `//! Crate doc line here.
use std::{io, fmt};
/// A frame.
#[derive(Debug)]
pub struct Frame<'a> { #[serde(default)] pub id: u64, name: &'a str }
pub struct Unit(u8);
impl<'a, F: Fn(u8) -> u8> Handler for Frame<'a> where F: Send {
    type Out = u8;
    pub(crate) async fn run(&self, c: char) -> Result<Vec<u8>, E> { let x = '{'; }
}
pub trait T { fn a(&self) -> impl Iterator<Item = u8>; }
macro_rules! m { () => {} }
lazy_static! { static ref X: u8 = 1; }
#[cfg(test)]
mod tests { fn t() {} }
const fn k() -> u8 { 1 }
`;
  assert.deepEqual(lines(text, 'rust'), [
    "4-5 pub struct Frame<'a>", '6-6 pub struct Unit(u8)',
    "7-10 impl<'a, F: Fn(u8) -> u8> Handler for Frame<'a> where F: Send",
    '9-9   pub(crate) async fn run(&self, c: char) -> Result<Vec<u8>, E>',
    '11-11 pub trait T', '11-11   fn a(&self) -> impl Iterator<Item = u8>',
    '12-12 macro_rules! m', '14-15 mod tests', '16-16 const fn k() -> u8',
  ]);
  const result = outline(text, 'rust');
  assert.equal(result.doc, 'Crate doc line here.');
  assert.deepEqual(result.items[0].fields, ['pub id: u64', "name: &'a str"]);
});

test('doc comments: the first sentence, but not licences, directives or trailing comments', () => {
  const doc = (text) => outline(text, 'jsx').items[0].doc;
  assert.equal(doc('/**\n * Adds two\n * numbers. Really.\n * @param a\n */\nfunction f(a) {}'), 'Adds two numbers.');
  assert.equal(doc('// Adds two numbers\n// together. Yes.\nfunction f() {}'), 'Adds two numbers together.');
  assert.equal(doc('/* Copyright 2020 */\nfunction f() {}'), undefined);
  assert.equal(doc('// eslint-disable-next-line x\nfunction f() {}'), undefined);
  assert.equal(doc('x() // about x\nfunction f() {}'), undefined);
  assert.equal(doc('// far away\n\nfunction f() {}'), undefined);
});

test('CRLF, BOM and non-ASCII names', () => {
  assert.deepEqual(lines('\uFEFFfunction привет(а) {\r\n  return 1\r\n}\r\nclass Ёж {}\r\n', 'jsx'), ['1-3 function привет(а)', '4-4 class Ёж']);
  assert.deepEqual(lines('\uFEFFdef f():\r\n    pass\r\n', 'python'), ['1-2 def f()']);
});

test('formatting', () => {
  const result = outline(`import a from 'a';\nexport const LIMIT = 1;\n/** Doc line for this one. */\nfunction f() {\n}\n`, 'jsx');
  assert.equal(formatOutline(result), '     imports: 1\n     constants: LIMIT\n4-5  function f()  // Doc line for this one.');
  assert.doesNotMatch(formatOutline(result, { docs: false }), /Doc/);
  assert.equal(countItems(result), 1);
  assert.equal(estimateTokens('abcd'.repeat(10)), 10);
  assert.equal(languageOf('a.css'), null);
});

test('broken code still gives what can be read', () => {
  for (const language of ['jsx', 'ts', 'tsx', 'python', 'go', 'csharp', 'java', 'rust']) {
    for (const text of ['', '}', '{{{', 'class', 'class A {', 'function f(', 'def f(', 'func (', 'fn <', 'type X =', 'enum E { a', 'const x = (', '@', '#[', 'import', 'x.y = ', 'interface I { a:']) outline(text, language);
  }
  assert.deepEqual(lines('function a() {}\nfunction b( {\nfunction c() {}', 'jsx')[0], '1-1 function a()');
});
