# codeskim

![codeskim: оглавление кода вместо целого файла](docs/cover.svg)

**ИИ-агент часто читает файл на 3000 токенов ради одной функции. Покажите ему сначала оглавление, а потом только нужные строки.**

[English version](README.md)

```console
$ npx github:cacawaca/codeskim src/shell.js
src/shell.js  ~3,096 -> ~236 tokens
         constants: OPERATORS; REDIRECT; ASSIGNMENT
      6  export class ShellSyntaxError extends Error
  12-58  export function tokenize(src)
  60-74  function skipHeredocs(src, i, pending)
 78-136  function readWord(src, start)  // Reads one shell word.
...
$ npx github:cacawaca/codeskim src/shell.js --lines 189-191
189  export function parse(src) {
190    const parser = new Parser(tokenize(src), src);
191    const list = parser.list(() => false);
```

У каждой записи есть номера строк, поэтому дальше можно прочитать ровно то, что нужно. Без зависимостей, без сети и без обращений к модели.

## Как пользоваться

```bash
npx github:cacawaca/codeskim src/app.ts            # один файл
npx github:cacawaca/codeskim src lib/util.py       # папки и файлы
npx github:cacawaca/codeskim src/app.ts --lines 40-80
```

Нужен Node.js 20 или новее. Чтобы агент пользовался этим сам, добавьте в CLAUDE.md или AGENTS.md:

```
Прежде чем читать файл с кодом длиннее 200 строк, запусти `npx github:cacawaca/codeskim <файл>`,
затем прочитай только нужные строки.
```

## Что попадает в оглавление

| Язык | Содержимое |
| :- | :- |
| JavaScript, TypeScript, JSX, TSX | функции, стрелочные функции, классы, методы, интерфейсы, типы, enum, `module.exports`, методы прототипов, обёртки вида `memo(() => ...)` |
| Python | функции, классы, методы с декораторами и типами, атрибуты классов, docstring |
| Go | функции, методы с получателем, структуры, интерфейсы, экспортируемые константы |
| C# | классы, record, структуры, интерфейсы, enum, делегаты, методы с атрибутами, свойства |
| Java | классы, record, enum, интерфейсы, аннотации, методы |
| Rust | функции, структуры, enum, трейты, блоки impl, модули, макросы |

Поля и значения enum записаны одной строкой в `{ ... }`. После `//` идёт первое предложение из комментария к функции. Тела функций не выводятся.

## Параметры

| Параметр | Что делает |
| :- | :- |
| `--lines 40-80` | печатает эти строки с номерами (`40` - одну строку, `40-` - до конца файла) |
| `--no-doc` | убирает комментарии |
| `--json` | выводит оглавление в JSON |

Коды возврата: 0 - всё в порядке, 1 - нет файлов на поддерживаемых языках, 2 - ошибка в параметрах или файл не читается. Папки `node_modules`, `.git`, `dist`, `build`, `bin`, `obj`, `target`, `vendor` и им подобные пропускаются, минифицированные файлы тоже.

## Ограничения

- Число токенов приблизительное (`~`): символы / 4, для текста не из ASCII символы / 2. У вашей модели числа будут другими, но соотношение изменится мало.
- Выигрыш зависит от файла. Длинные функции сжимаются сильно, а файл из одних объявлений типов почти не уменьшится.
- Это аккуратный сканер, а не компилятор. Он понимает строки, шаблоны, регулярные выражения, JSX и комментарии, но не вычисляет типы и не раскрывает макросы.
- Функции внутри функций и методы в объектных литералах не показываются.

## Как проверяли

При разработке результат сравнивали с настоящими парсерами: `ast` на стандартной библиотеке Python (2228 файлов, расхождений нет), `javac` на части JDK (совпали 4975 файлов из 4976) и компилятор TypeScript на пакетах npm (3925 из 3949, остальное в основном минифицированный код и случаи, которые два инструмента считают по-разному). Go и Rust проверены только глазами и модульными тестами.

## Похожие инструменты

[Repomix](https://github.com/yamadashy/repomix) собирает весь репозиторий в один файл и умеет сжимать его до сигнатур. Берите его, когда нужно передать проект целиком, а codeskim - когда нужно посмотреть один файл и перейти к точным строкам.

<!-- family -->
## Другие инструменты

Маленькие, без зависимостей, каждый делает одно дело.

| | |
| :- | :- |
| **Экономия токенов** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Дизайн** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Безопасность** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Код и агенты** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Разработка ИИ-приложений** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [mdchunk](https://github.com/cacawaca/mdchunk) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Тексты и данные** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

Лицензия: MIT
