# codeskim

![codeskim: The outline of a code file instead of the whole file](docs/cover.svg)

**An AI agent often reads a 3,000-token file to find one function. Show it the outline first, then only the lines it needs.**

[Русская версия](README.ru.md)

```console
$ npx github:cacawaca/codeskim src/shell.js
src/shell.js  ~3,096 -> ~236 tokens
         constants: OPERATORS; REDIRECT; ASSIGNMENT
      6  export class ShellSyntaxError extends Error
  12-58  export function tokenize(src)
  60-74  function skipHeredocs(src, i, pending)
 78-136  function readWord(src, start)  // Reads one shell word.
138-150  function endOfDoubleQuote(src, open, subs)
152-170  function endOfParen(src, open)
172-180  function endOfBrace(src, open)
189-194  export function parse(src)
196-361  class Parser
197-201    constructor(tokens, src)
...
$ npx github:cacawaca/codeskim src/shell.js --lines 189-191
189  export function parse(src) {
190    const parser = new Parser(tokenize(src), src);
191    const list = parser.list(() => false);
```

Every entry has its line range, so the follow-up read can be exact. No dependencies, no network, no model calls.

## Usage

```bash
npx github:cacawaca/codeskim src/app.ts            # one file
npx github:cacawaca/codeskim src lib/util.py       # folders and files
npx github:cacawaca/codeskim src/app.ts --lines 40-80
```

Needs Node.js 20 or newer. To make a coding agent use it, add a line like this to your CLAUDE.md or AGENTS.md:

```
Before reading a code file longer than 200 lines, run `npx github:cacawaca/codeskim <file>`,
then read only the lines you need.
```

## What it shows

| Language | Outline |
| :- | :- |
| JavaScript, TypeScript, JSX, TSX | functions, arrow functions, classes, methods, interfaces, types, enums, `module.exports`, prototype methods, `memo(() => ...)` wrappers |
| Python | functions, classes, methods with decorators and type hints, class attributes, docstrings |
| Go | functions, methods with receivers, structs, interfaces, exported constants |
| C# | classes, records, structs, interfaces, enums, delegates, methods with attributes, properties |
| Java | classes, records, enums, interfaces, annotations, methods |
| Rust | functions, structs, enums, traits, impl blocks, modules, macros |

Fields and enum values go on one line in `{ ... }`. The first sentence of a doc comment follows `//`. Function bodies are left out.

## Options

| Option | Effect |
| :- | :- |
| `--lines 40-80` | print these lines with numbers (`40` for one line, `40-` to the end) |
| `--no-doc` | leave out doc comments |
| `--json` | outline as JSON, for scripts |

Exit codes: 0 ok, 1 no supported code file found, 2 bad usage or unreadable file. Folders named `node_modules`, `.git`, `dist`, `build`, `bin`, `obj`, `target`, `vendor` and similar are skipped, and so are minified files.

From JavaScript: `import { outline, formatOutline } from 'codeskim'`.

## Limits

- Token numbers are estimates (`~`): characters / 4, and characters / 2 for non-ASCII text. Your model's tokenizer will differ, the ratio much less.
- The gain depends on the file. Long function bodies shrink a lot; a file that is all type declarations hardly shrinks.
- It is a careful scanner, not a compiler. It knows strings, templates, regular expressions, JSX and comments, but does not resolve types or macros. Code produced by Rust macros or hidden behind C# `#if` branches with unbalanced braces can be missed.
- Functions inside other functions, and object literals full of methods, are not listed.

## How it was checked

During development the outlines (names, kinds, line ranges) were compared with real parsers: Python's `ast` on the standard library (2,228 files, no differences), `javac` on part of the JDK (4,975 of 4,976 files identical) and the TypeScript compiler on packages from npm (3,925 of 3,949; the rest are mostly minified code or cases the two tools count differently). Go and Rust were only checked by eye and with unit tests.

## Related

[Repomix](https://github.com/yamadashy/repomix) packs a whole repository into one file and can compress it to signatures with Tree-sitter. Use it to hand over a full project at once; use codeskim to look at one file or folder and then jump to exact lines.

<!-- family -->
## More tools

Small, no dependencies, one job each.

| | |
| :- | :- |
| **Saving tokens** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Design** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Safety** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Code and agents** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Building AI apps** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Text and data** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

## License

MIT
