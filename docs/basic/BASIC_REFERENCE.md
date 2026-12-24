# SHTF OS BASIC: Programming Reference

© 2026 Scot D Forshaw. Apache-2.0. For SHTF OS v0.10.0.

SHTF OS BASIC is a small classic BASIC interpreter built into SHTF OS v0.10.0. It has no third-party code, no `eval` and no network access, and it runs entirely inside the OS. A program can calculate, print, draw on its own canvas, play tones, read and write files in the vault it was opened from, and talk to a USB serial port you choose.

## 1. Introduction

This reference describes the language as the interpreter implements it. Every example in it was run against the interpreter source in `src/apps/basic.js` (SHTF OS 0.10.0) before it was included.

### 1.1 Starting BASIC

| App | What it is for |
| --- | --- |
| BASIC | Editor plus output pane. Write, run, save and renumber programs. Saved as `.bas` files in a vault. |
| BASIC Runner | A window with only the output and canvas. Double-click a `.bas` file, or use Open with in Files, or Run in Tools. |

The BASIC toolbar has Run, Stop, Open, Save, Save as, Clear output, Renumber and Help. Ctrl/Cmd+Enter runs the program, Ctrl/Cmd+S saves it and Esc stops it. The Help button shows a one-screen summary of the language. The Runner has Restart, Stop, Edit, Clear text and Help.

Save puts the file into the open vault. Save the vault afterwards, as for any other vault change. The Tools app lists every `.bas` file in a `Tools/` folder of any open vault, so a program placed there is one click from Run.

### 1.2 Your first program

```
10 PRINT "Hello from SHTF OS"
20 PRINT "2 + 3 ="; 2 + 3
```

Output:

```
Hello from SHTF OS
2 + 3 = 5
```

### 1.3 Two ways to write a program

A program is either **numbered** or **labelled**. Never mix the two.

| Style | Example | Notes |
| --- | --- | --- |
| Numbered | `10 GOTO 10` | Every non-blank line starts with a number. Lines run in number order, not file order. A repeated number replaces the earlier line. Errors report the line number. |
| Labelled | `again:` then `GOTO again` | No line numbers. A label is a name followed by a colon at the start of a line, and a statement may follow it. Errors report the file line. |

If some lines have numbers and some do not, the program stops with `LINE WITHOUT NUMBER`. A label cannot be a BASIC word such as `LOOP`, `FILES` or `DATA`. Renumber works on numbered programs and updates the targets of GOTO, GOSUB, THEN, ELSE and ON..GOTO/GOSUB.

### 1.4 How a program runs

- Statements on one line are separated by a colon (`:`).
- Keywords, function names and variable names are not case-sensitive. Text in quotes keeps its case.
- A program runs cooperatively. The interpreter hands control back to the browser regularly, so Stop always works, even in `GOTO 10`.
- The text output area keeps the last 150,000 characters. The canvas appears on the first graphics statement.
- Programs end when they reach `END`, `STOP` or the last line. Open files are closed automatically.
- `INKEY$` and the mouse need the output pane to have focus. Pressing Run puts focus there. Click it if focus has moved.

## 2. Language basics

### 2.1 Data types

BASIC has two types: numbers and text.

| Type | Written as | Notes |
| --- | --- | --- |
| Number | `42`, `3.5`, `.5`, `1E3`, `&HFF` | Every number is a double-precision float. There are no integer types. `&H` introduces a hexadecimal constant. |
| Text | `"hello"` | A string in double quotes. A string cannot contain a double quote. Use `CHR$(34)`. Maximum 5,000,000 characters. |

Mixing the two is an error: `"a" + 1` gives `TYPE MISMATCH`. Convert with `STR$` and `VAL`.

### 2.2 Variables

A variable name starts with a letter or underscore and continues with letters, digits and underscores. A name ending in `$` holds text. Anything else holds a number. A variable you have not set is `0` or `""`. Only `$` is a valid suffix. `A%` and `A#` are syntax errors.

```
COUNT = 0
NAME$ = "Scot"
LET TOTAL = COUNT + 1     ' LET is optional
```

The name `PI` is predefined as 3.14159265. Names that start with `FN` belong to user functions (section 3, `DEF FN`). A BASIC keyword cannot be used as a variable name.

A misspelt function name is not always an error. Any unknown name followed by brackets is treated as an array, so `PRINT FRE(0)` quietly prints `0`. A name with no brackets that nothing has set gives `0`. Check spelling when a result is unexpectedly zero or empty.

### 2.3 Arrays

`DIM A(10)` creates an array with elements `0` to `10`, so eleven elements. Arrays can have several dimensions, `DIM G(7,7)`, and can be text, `DIM N$(20)`. Using an array that was never dimensioned creates it automatically with indexes `0` to `10` in each dimension. An index outside the range gives `BAD SUBSCRIPT`. Repeating `DIM` for the same name empties it. The total size of one array is limited to 4,000,000 elements. A scalar and an array may share a name: `A` and `A(1)` are different things.

### 2.4 Operators

From highest to lowest precedence:

| Level | Operators | Notes |
| --- | --- | --- |
| 1 | `^` | Power. Left to right, so `2^3^2` is 64. Binds tighter than unary minus, so `-2^2` is -4. |
| 2 | unary `-` `+` |  |
| 3 | `*` `/` `MOD` | `/` is floating-point division. `MOD` takes the sign of the left value. Division by zero gives `DIVISION BY ZERO`. |
| 4 | `+` `-` | `+` also joins two strings. |
| 5 | `=` `<>` `<` `>` `<=` `>=` | Both sides must be the same type. Strings compare in character-code order. |
| 6 | `NOT` | Bitwise. |
| 7 | `AND` | Bitwise. |
| 8 | `OR` `XOR` | Bitwise. |

There is no integer-division operator. Use `INT(A / B)`.

### 2.5 True and false

A comparison gives `-1` for true and `0` for false. `IF` treats any non-zero number as true. `AND`, `OR`, `XOR` and `NOT` work on the 32-bit integer part of their operands, so they are exact with `-1` and `0`, as in `IF A > 1 AND B < 5`. `NOT 0` is `-1`, but `NOT 5` is `-6`.

### 2.6 Comments

`REM` makes the rest of the line a comment. A single quote `'` does the same and may follow a statement on the same line.

```
10 REM  A whole-line comment
20 X = 1   ' an end-of-line comment
```

### 2.7 PRINT formatting rules

These rules affect nearly every program, so they are worth knowing early.

- A number prints with a leading space if it is zero or positive, and a minus sign if negative, followed by a trailing space. `PRINT 5` prints `5`. Use `TRIM$(STR$(N))` when you need the bare digits, for example when writing a CSV file.
- Numbers show up to nine significant digits.
- Text prints exactly as it is. Two text items printed one after another touch each other.
- A semicolon `;` joins items with nothing between. A comma `,` jumps to the next 14-column zone. A semicolon or comma at the end of a PRINT stops the new line.
- `TAB(n)` moves to column n. `SPC(n)` prints n spaces. Both work only inside PRINT.
- `?` is a short form of PRINT.

## 3. Statement reference

This section covers the core language. Graphics, sound, files and serial statements are in sections 5 to 7, and section 10 lists every statement in one table.

### 3.1 Output and input

**PRINT** `[#n,] [USING fmt;] items`

Prints numbers and text. Items are separated by `;` (join), `,` (next 14-column zone) or nothing. `PRINT #n,` sends to an open file or serial port instead of the screen (section 7).

```
10 PRINT "X ="; X, "Y ="; Y
20 PRINT TAB(10); "indented"; SPC(3); "gap"
30 PRINT "no newline";
```

**PRINT USING** `fmt; list`

Formats numbers and text with a pattern. The pattern repeats for as long as values remain.

| Pattern | Meaning |
| --- | --- |
| `#` | One digit position. Numbers are right-aligned in the field. |
| `.` | Decimal point. The `#` signs after it set the number of decimals, and the value is rounded. |
| `,` | Inside a numeric field, adds thousands separators. |
| `+` | At the start of a field, always shows the sign. |
| `!` | First letter of a text value. |
| `&` | The whole text value. |
| `_` | The next character is printed literally, for example `_#`. |
| anything else | Printed as it stands. |

If a number is too wide for its field, it prints in full with a `%` in front.

```
10 PRINT USING "###,###.##"; 1234.5      ' 1,234.50
20 PRINT USING "Name: & Age: ##"; "Bob"; 42
30 PRINT USING "#.# "; 1.25; 2.5; 3.75    ' format reused: 1.3 2.5 3.8
```

**INPUT** `["prompt";] var [, var ...]`

Waits for a line typed into the box under the output. With a prompt string, the prompt is shown followed by a space. Without one, the program shows ` ?  `. With several variables, the user types values separated by commas. If a value cannot be read as the variable’s type, the interpreter prints `?REDO FROM START` and asks again. With one text variable, the whole line is taken, commas included.

```
10 INPUT "Name"; N$
20 INPUT "Two numbers"; A, B
30 PRINT "Hello "; N$; " - sum is"; A + B
```

**LINE INPUT** `["prompt";] text$`

Reads a whole line into a text variable, whatever it contains. `LINE INPUT #n, text$` reads a line from a file or serial port.

**CLS** clears the text output. It does not clear the canvas (use `GCLS`).

### 3.2 Decisions and jumps

**IF** `condition THEN statements [ELSE statements]`

Also `IF condition THEN line` and `IF condition GOTO line` (a label works in place of a line number). Everything after `THEN` up to `ELSE` or the end of the line is part of the true branch, so a colon keeps more statements inside it. `IF` is a single-line statement. There is no `END IF` and no block form. An IF can sit inside the THEN branch of another IF, but the first `ELSE` on the line is always the one used when the outer test is false. For anything more than one level, put each IF on its own line or branch with a label.

```
10 IF X > 0 THEN PRINT "positive" : N = N + 1 ELSE PRINT "zero or less"
20 IF A$ = "" THEN 100
```

**GOTO** `target`, **GOSUB** `target`, **RETURN**

A target is a line number or a label name. `GOSUB` calls a subroutine and `RETURN` comes back to the statement after it. Subroutines may nest up to 500 deep. `RETURN` with no waiting `GOSUB` gives `RETURN WITHOUT GOSUB`.

**ON** `expression GOTO target, target, ...` and **ON** `expression GOSUB target, ...`

Jumps to the nth target, counting from 1. If the value is below 1 or above the number of targets, nothing happens and the program continues with the next line.

```
10 INPUT "Choose 1-3"; C
20 ON C GOSUB 100, 200, 300
```

**END** and **STOP** both end the program.

### 3.3 Loops

**FOR** `var = start TO end [STEP step]` ... **NEXT** `[var [, var ...]]`

The body always runs at least once, even if `start` is already beyond `end`. This differs from many modern BASICs. `STEP` may be negative or fractional. `NEXT J, I` closes two nested loops. `NEXT` without a variable closes the innermost one.

```
10 FOR I = 10 TO 1 STEP -3 : PRINT I; : NEXT I      ' 10 7 4 1
```

**WHILE** `condition` ... **WEND**

Runs the body while the condition is true. It can run zero times.

**DO** `[WHILE|UNTIL condition]` ... **LOOP** `[WHILE|UNTIL condition]`

Put the test after `DO` to test before the first pass, or after `LOOP` to run the body at least once. With no test, the loop runs forever until `EXIT DO`.

**EXIT DO** and **EXIT WHILE** leave the innermost loop of that kind. There is no `EXIT FOR`. Use a `GOTO` to a label after the `NEXT`.

```
10 DO
20   N = N + 1
30   IF N = 3 THEN EXIT DO
40 LOOP
```

### 3.4 Variables, data and functions

**LET** `var = expression`. The word `LET` is optional.

**DIM** `name(max [, max ...]) [, name(...)]`. Declares arrays (section 2.3).

**SWAP** `a, b`. Exchanges two variables or array elements of the same type.

**DATA** `value, value, ...`, **READ** `var [, var ...]`, **RESTORE**

`DATA` lines may appear anywhere in the program. The interpreter gathers all of them in program order before it starts, and `READ` takes the next value each time. `RESTORE` goes back to the first value. It takes no line number. Reading past the end gives `OUT OF DATA`.

Numbers can be negative (`-5`). Put text in double quotes. Unquoted words are accepted when they are plain names, but anything with spaces or punctuation must be quoted, because the line is split into the same tokens as any other BASIC line.

```
10 DATA "Alpha", 12, "Bravo", -7
20 FOR I = 1 TO 2 : READ N$, V : PRINT N$; V : NEXT I
```

**DEF FN** `FNname[(params)] = expression`

Defines a one-line function. The name must start with `FN`, and may end in `$` for a text result. Parameters are local to the call. The definition can be anywhere in the program, because a `DEF` that starts its line is registered before the program runs. The body ends at the first colon. A call with the wrong number or type of arguments gives `WRONG NUMBER OF ARGUMENTS` or `TYPE MISMATCH`. Functions may call other functions up to 100 deep.

```
10 DEF FNC(F) = (F - 32) * 5 / 9
20 PRINT FNC(212)               ' 100
30 DEF FNTAG$(S$) = "<" + S$ + ">"
```

### 3.5 Program control

| Statement | What it does |
| --- | --- |
| `RANDOMIZE [seed]` | Seeds `RND`. With a number, the sequence is repeatable. With none, it uses the clock. |
| `SLEEP ms` | Pauses for ms milliseconds, at most 5,000 per statement. Use it to slow animations and to avoid hogging the browser in polling loops. |
| `RUN "file"` | Loads another `.bas` file from the vault and starts it. Variables are cleared. |
| `CHAIN "file"` | Same, but variables keep their values. At most 50 RUN or CHAIN jumps per run. |
| `REM text` or `' text` | Comment. |

## 4. Function reference

Functions that take no argument may be written with or without empty brackets, for example `TIMER`, `INKEY$` and `DATE$`. In the lists below, `s` is text, `n` is a number and `c` is a colour.

### 4.1 Numeric functions

| Function | Returns |
| --- | --- |
| `ABS(n)` | Absolute value. |
| `SGN(n)` | -1, 0 or 1 for negative, zero or positive. |
| `INT(n)` | Rounds down to the next whole number. `INT(-3.5)` is -4. |
| `FIX(n)` | Removes the fraction, rounding toward zero. `FIX(-3.5)` is -3. |
| `SQR(n)` | Square root. |
| `EXP(n)` | e to the power n. |
| `LOG(n)` | Natural logarithm. For base 10 use `LOG(n) / LOG(10)`. |
| `SIN(n)` `COS(n)` `TAN(n)` | Trigonometry. Angles are in radians. |
| `ATN(n)` | Arctangent, in radians. |
| `PI` | 3.14159265. Also a predefined variable. |
| `RND` or `RND(n)` | A random number from 0 up to but not including 1. The argument is ignored. For a whole number from 1 to 6 use `INT(RND * 6) + 1`. `RANDOMIZE seed` makes the sequence repeatable. |
| `TIMER` | Seconds since midnight UTC, with milliseconds. Uses the SHTF OS clock. |

The `^` operator does powers, and `MOD` gives remainders. There is no hyperbolic or inverse-sine function. Use `ATN` and `SQR`: `ASIN(x) = ATN(x / SQR(1 - x * x))`.

### 4.2 Text functions

| Function | Returns |
| --- | --- |
| `LEN(s)` | Number of characters. |
| `LEFT$(s, n)` | The first n characters. |
| `RIGHT$(s, n)` | The last n characters. n of 0 gives an empty string. |
| `MID$(s, start [, n])` | n characters from position `start`, counting from 1. Without n, the rest of the string. Use a start of 1 or more. |
| `INSTR(s, find)` | Position (from 1) of the first `find` inside `s`, or 0 if it is not there. There is no start-position argument. |
| `UCASE$(s)` `LCASE$(s)` | Upper or lower case. |
| `TRIM$(s)` | Removes spaces from both ends. |
| `REPLACE$(s, old, new)` | Replaces every `old` with `new`. |
| `STR$(n)` | The number as text. Non-negative numbers get a leading space, so use `TRIM$(STR$(n))` for the bare digits. |
| `VAL(s)` | The number at the start of the text, or 0 if there is none. Reads `12abc` as 12 and `3.5e2` as 350. It does not read `&H` hex. |
| `CHR$(n)` | The character with that code. `CHR$(10)` is a line feed and `CHR$(34)` is a double quote. |
| `ASC(s)` | Character code of the first character, or 0 for an empty string. |
| `HEX$(n)` | The whole-number part as upper-case hexadecimal. |
| `SPACE$(n)` | n spaces. |
| `STRING$(n, c)` | n copies of a character. The second argument is a character code or text, and only its first character is used. |

### 4.3 Date, time and location

| Function | Returns |
| --- | --- |
| `DATE$` | Today’s date in UTC as `YYYY-MM-DD`. |
| `TIME$` | The time in UTC as `HH:MM:SS`. |
| `LOC$(lat, lon)` | A six-character Maidenhead locator for a latitude and longitude in decimal degrees, for example `IO84ma`. South and west are negative. |

`DATE$`, `TIME$` and `TIMER` come from the SHTF OS clock, which can be set from the Clock app.

### 4.4 Keyboard and mouse

| Function | Returns |
| --- | --- |
| `INKEY$` | The next key pressed since it was last read, or an empty string if none. Printable keys return the character. Special keys return `UP`, `DOWN`, `LEFT`, `RIGHT`, `ENTER`, `BACKSPACE` or `TAB`. Up to 64 keys are remembered. |
| `MOUSEX` `MOUSEY` | Pointer position over the canvas, in canvas pixels. |
| `MOUSEB` | Button state: 1 left, 2 right, 4 middle, or the sum of those held down. 0 when none. |

`INKEY$` returns keys typed while the output pane has focus. Pressing Run puts focus there. Click the output or the canvas if focus has moved elsewhere.

### 4.5 Graphics and image functions

| Function | Returns |
| --- | --- |
| `RGB(r, g, b)` | A colour made from red, green and blue, each 0 to 255. |
| `RED(c)` `GREEN(c)` `BLUE(c)` | The 0 to 255 part of a colour. Works on palette numbers 0 to 15 as well as `RGB()` values. |
| `GETPIXEL(x, y)` | The colour of one pixel as an `RGB()`-style value, so compare it with `RGB()` results, not with 0 to 15. Outside the canvas it returns 0. |
| `SCRW` `SCRH` | Width and height of the canvas. 0 before any graphics call. |
| `IMGW` `IMGH` | Width and height of the last image loaded with `LOADIMG`. |

### 4.6 File and serial functions

| Function | Returns |
| --- | --- |
| `EOF(n)` | -1 if there is nothing more to read from channel n (end of a file, or no waiting serial data), otherwise 0. |
| `EXISTS(name)` | -1 if the file is in the vault, otherwise 0. |
| `RECV$(n)` | Everything waiting on serial channel n, as one piece of text. Empties the buffer. |

### 4.7 Hints

- A function applied to the wrong type does not always stop the program. `SQR("a")` gives `NaN`.
- Text functions return new text and never change the original.
- To test a function in a hurry, run a one-line program: `10 PRINT HEX$(255)`.

## 5. Graphics, colour, mouse and images

Graphics draw on a canvas that appears above the text output the first time a graphics statement runs. The origin `(0, 0)` is the top-left corner. X increases to the right and Y increases downwards. Coordinates are rounded down to whole pixels. A pixel outside the canvas is ignored when drawing, and a coordinate beyond one million in either direction gives `ILLEGAL FUNCTION CALL`.

### 5.1 Setting up the canvas

**SCREEN** `w, h` sets the canvas size, from 1 to 1024 wide and 1 to 768 high, and clears it to black. The default canvas is 320 by 200. The canvas is shown at a whole-number zoom (up to 4 times) that fits the window. Call `SCREEN` once at the top of the program.

**GCLS** `[colour]` fills the whole canvas with a colour, black by default.

**COLOR** `c` sets the default drawing colour for statements that omit a colour. It starts as 15 (white).

### 5.2 Colours

A colour is a number. Values 0 to 15 are the standard palette. For any other colour use `RGB(r, g, b)`, which returns a value that every graphics statement accepts.

| No. | Colour | No. | Colour |
| --- | --- | --- | --- |
| 0 | Black | 8 | Dark grey |
| 1 | Blue | 9 | Light blue |
| 2 | Green | 10 | Light green |
| 3 | Cyan | 11 | Light cyan |
| 4 | Red | 12 | Light red |
| 5 | Magenta | 13 | Light magenta |
| 6 | Brown | 14 | Yellow |
| 7 | Light grey | 15 | White |

```
10 SCREEN 200, 100
20 ORANGE = RGB(255, 128, 0)
30 RECT 10, 10, 80, 40, ORANGE, 1
```

### 5.3 Drawing statements

In each statement the colour is optional and defaults to the `COLOR` value.

| Statement | What it does |
| --- | --- |
| `PSET x, y [, c]` | Sets one pixel. |
| `LINE x1, y1, x2, y2 [, c]` | Draws a straight line. |
| `RECT x, y, w, h [, c [, fill]]` | Draws a rectangle with one corner at `x, y`. It covers `x` to `x + w` and `y` to `y + h`, end pixels included. A last argument that is not 0 fills it. Negative `w` or `h` draw to the left or upward. |
| `CIRCLE x, y, r [, c [, fill]]` | Draws a circle of radius r around `x, y`. A last argument that is not 0 fills it. |
| `PAINT x, y [, c]` | Flood fill. Fills the connected area that has the same colour as the pixel at `x, y`. If that pixel is already colour `c`, nothing happens. |

There is no statement that draws text on the canvas. Text from `PRINT` appears below the canvas. To label a drawing, print the label, or draw characters yourself from lines and rectangles.

### 5.4 Drawing and erasing a moving object

The canvas is a plain pixel buffer, so an object stays where you drew it. To animate, redraw it in black at its old place before drawing it at its new one. Use `SLEEP` to set the pace and `INKEY$` to read the keys.

```
10 REM  Bouncing ball. Q quits.
20 SCREEN 320, 200
30 X = 160 : Y = 100 : DX = 3 : DY = 2
40 DO
50   CIRCLE X, Y, 6, 0, 1
60   X = X + DX : Y = Y + DY
70   IF X < 6 OR X > 313 THEN DX = -DX
80   IF Y < 6 OR Y > 193 THEN DY = -DY : BEEP
90   CIRCLE X, Y, 6, 12, 1
100  K$ = INKEY$
110  SLEEP 15
120 LOOP UNTIL K$ = "q" OR K$ = "Q"
```

Collision tests can use `GETPIXEL`. The example game `examples/invaders.bas` in the SHTF OS repository checks whether a bullet has hit a bunker by comparing `GETPIXEL(x, y)` with the bunker’s `RGB()` colour.

### 5.5 Mouse

`MOUSEX` and `MOUSEY` give the pointer position over the canvas, and `MOUSEB` gives the buttons. Click the canvas once to give it focus.

```
10 SCREEN 320, 200
20 DO
30   IF MOUSEB = 1 THEN PSET MOUSEX, MOUSEY, 14
40   SLEEP 5
50 LOOP UNTIL INKEY$ = "q"
```

### 5.6 Images

**LOADIMG** `"name" [, x, y [, w, h]]` draws an image from the vault onto the canvas. The browser decodes PNG, JPEG, WebP, GIF, BMP and AVIF files, up to 16 megapixels. Transparent areas blend with what is already on the canvas.

| Form | Result |
| --- | --- |
| `LOADIMG "a.png"` | Fills the whole canvas. If you have not called `SCREEN`, the canvas is first resized to the image, shrunk to fit 1024 by 768 if needed. |
| `LOADIMG "a.png", x, y` | Draws at its own size with its top-left corner at `x, y`. |
| `LOADIMG "a.png", x, y, w, h` | Draws scaled to `w` by `h`. |

After a load, `IMGW` and `IMGH` hold the image’s original size. The image must be in the vault the program was opened from.

**SAVEIMG** `"name"` saves the canvas as a PNG file in the vault. A `.png` extension is added if missing. The file may be up to 8 MB.

```
10 SCREEN 320, 200
20 LOADIMG "Pictures/map.png"
30 CIRCLE 160, 100, 12, RGB(255, 0, 0)
40 SAVEIMG "Pictures/map-marked"
```

## 6. Sound

Sound is a square-wave tone played through the browser's audio. Browsers only allow sound after you interact with the page, and pressing Run counts. Each sound statement waits until the tone has finished before the next statement runs. Stop cuts a tone short.

| Statement | What it does |
| --- | --- |
| `BEEP` | A short beep: 880 Hz for 150 ms. |
| `SOUND hz, ms [, volume]` | One tone. Frequency is limited to 20 to 20,000 Hz and length to 0 to 10,000 ms. Volume is 0 to 100 and defaults to 40. |
| `PLAY "string"` | A tune written in music notation (below). |

### 6.1 PLAY strings

A PLAY string is a list of commands, optionally separated by spaces. Notes are case-insensitive.

| Command | Meaning |
| --- | --- |
| `A` to `G` | A note. Add `#` or `+` after it for sharp and `-` for flat. A number after it sets that note's length, and each `.` adds half again: `C8.` |
| `On` | Octave 0 to 8. The default is 4. `O4 A` is 440 Hz and `O4 C` is middle C. |
| `Ln` | Default note length. 1 is a whole note, 4 a quarter, 8 an eighth, up to 64. The default is 4. |
| `Tn` | Tempo in quarter notes per minute, 32 to 255. The default is 120. |
| `<` and `>` | Down or up one octave. |
| `Pn` or `Rn` | A rest of that length. Dots work as for notes. |
| `Nn` | A note by number, 0 to 96. `N0` is a rest and `N58` is 440 Hz. |
| `MS` `ML` `MN` `MB` | Accepted and ignored. |

Each note sounds for seven eighths of its length, followed by a short gap. A bad string stops with `BAD PLAY STRING`. One PLAY string may hold up to 2,000 notes and 120 seconds.

```
10 PLAY "T140 O4 L8 C C G G A A L4 G"
20 PLAY "L8 F F E E D D L4 C"
```

### 6.2 Morse code

This program sends text as Morse code, one tone per dit or dah. It reads the code table from `DATA` (the strings must be in quotes, because a bare dot is not a valid token).

```
10 REM  Morse code beeper. Dit = 80 ms, dah = 3 dits.
20 U = 80
30 DIM M$(36)
40 FOR I = 0 TO 35 : READ M$(I) : NEXT I
50 DATA ".-","-...","-.-.","-..",".","..-.","--.","....","..",".---","-.-",".-..","--"
60 DATA "-.","---",".--.","--.-",".-.","...","-","..-","...-",".--","-..-","-.--","--.."
70 DATA "-----",".----","..---","...--","....-",".....","-....","--...","---..","----."
80 INPUT "Text"; T$
90 T$ = UCASE$(T$)
100 FOR I = 1 TO LEN(T$)
110   C$ = MID$(T$, I, 1) : A = ASC(C$) : K = -1
120   IF A >= 65 AND A <= 90 THEN K = A - 65
130   IF A >= 48 AND A <= 57 THEN K = A - 48 + 26
140   IF C$ = " " THEN SLEEP 7 * U
150   IF K >= 0 THEN PRINT M$(K); " "; : GOSUB 200
160 NEXT I
170 PRINT
180 END
200 FOR J = 1 TO LEN(M$(K))
210   IF MID$(M$(K), J, 1) = "." THEN SOUND 700, U ELSE SOUND 700, 3 * U
220   SLEEP U
230 NEXT J
240 SLEEP 2 * U
250 RETURN
```

Typing `sos 73` prints `... --- ... --... ...--` and sounds it.

## 7. Files, vaults and serial ports

### 7.1 What a program can reach

A program can read and write only the vault it was opened from. It cannot reach another vault, the `System/` folder, anything on the computer outside the vault, or the network. If the vault is locked when a program first touches a file, the program asks for the vault to be unlocked and stops with `VAULT LOCKED` if that is declined.

File names are vault paths such as `Logs/radio.csv`. Use forward slashes (backslashes are converted). A name that contains `..`, starts with `System`, is longer than 400 characters or holds control characters gives `BAD FILE NAME`.

Changes go into the open vault. Save the vault in the Vault app to keep them.

### 7.2 Text files

**OPEN** `"name" FOR INPUT|OUTPUT|APPEND AS #n`

| Mode | Behaviour |
| --- | --- |
| `INPUT` | Reads the file. A missing file gives `FILE NOT FOUND`. Lines may end in LF or CRLF. |
| `OUTPUT` | Starts a new empty file, replacing any existing one. |
| `APPEND` | Adds to the end of an existing file, or creates it. |

The channel number `n` is a whole number. `#` before it is optional in `OPEN` and required in the statements below. At most four channels can be open at once, counting serial ports, and a number cannot be opened twice.

| Statement | What it does |
| --- | --- |
| `PRINT #n, items` | Writes text to the file. The same formatting rules as PRINT apply, including the spaces around numbers. |
| `INPUT #n, a, b$` | Reads one line and splits it at commas into the variables. A value that is not a number gives `TYPE MISMATCH`. |
| `LINE INPUT #n, a$` | Reads one whole line. |
| `EOF(n)` | -1 when there is nothing left to read. |
| `CLOSE [#n [, #m ...]]` | Closes the channels named, or every channel if none are named. |
| `KILL "name"` | Deletes a file from the vault. |
| `FILES ["prefix"]` | Lists files whose names start with the prefix, with their sizes, up to 200. |
| `EXISTS("name")` | -1 if the file exists, otherwise 0. |

A file opened for `OUTPUT` or `APPEND` is held in memory and written to the vault when you `CLOSE` it, or when the program ends. A single file can hold up to 8,000,000 characters.

Files are text (UTF-8). To write a number without the padding spaces that PRINT adds, convert it first with `TRIM$(STR$(n))`.

```
10 REM  Radio log: appends one line per contact to Logs/radio.csv
20 F$ = "Logs/radio.csv"
30 IF NOT EXISTS(F$) THEN OPEN F$ FOR OUTPUT AS #1 : PRINT #1, "date,time,call,freq,rst" : CLOSE #1
40 LINE INPUT "Callsign (blank to finish): "; C$
50 IF C$ = "" THEN GOTO 120
60 INPUT "Freq MHz"; Q
70 INPUT "RST"; R$
80 OPEN F$ FOR APPEND AS #1
90 PRINT #1, DATE$; ","; TIME$; ","; UCASE$(C$); ","; TRIM$(STR$(Q)); ","; R$
100 CLOSE #1
110 GOTO 40
120 PRINT "Log so far:"
130 OPEN F$ FOR INPUT AS #1
140 WHILE NOT EOF(1) : LINE INPUT #1, L$ : PRINT L$ : WEND
150 CLOSE #1
```

Output after two contacts:

```
date,time,call,freq,rst
2026-12-19,12:34:56,M0RWV,14.2,59
2026-12-19,12:34:56,G4ABC,7.1,57
```

### 7.3 Running other programs

`RUN "file.bas"` and `CHAIN "file.bas"` replace the running program with another one from the same vault. `CHAIN` keeps the variables, so the first program can pass values on. At most 50 jumps are allowed in one run.

```
' chain1.bas
10 N = 41
20 PRINT "Part one, N ="; N
30 CHAIN "chain2.bas"
```

```
' chain2.bas
10 N = N + 1
20 PRINT "Part two, N ="; N
```

Running `chain1.bas` prints `Part one, N = 41` and `Part two, N = 42`.

### 7.4 Serial ports (Chrome and Edge)

Serial uses the browser's Web Serial feature, so it works in Chrome and Edge on a computer and not in Firefox or Safari. SHTF OS shows the browser's port chooser when the program opens the port, and you pick the device. A program cannot choose a port by itself.

**OPEN** `"serial:baud[:eol]" AS #n` (or `:hex`, below)

The baud rate is a number such as `9600` or `115200`. The optional line ending is `cr`, `lf` or `crlf` and is used on text you send. The default is `crlf`.

```
10 OPEN "serial:9600:cr" AS #1
```

| Statement | What it does |
| --- | --- |
| `PRINT #n, items` | Sends the text followed by the line ending. End the PRINT with `;` to send no ending. |
| `INPUT #n, a$` and `LINE INPUT #n, a$` | Wait for one line from the device, up to 5 seconds. If the time runs out, whatever has arrived is returned, which may be an empty string. |
| `RECV$(n)` | Takes everything waiting right now, without waiting for a line end. |
| `EOF(n)` | -1 when nothing is waiting to be read. |
| `CLOSE #n` | Closes the port. Ports also close when the program ends or is stopped. |

Serial text is read as UTF-8, so the channel is meant for text protocols such as GPS (NMEA), AT commands and similar. Because a timed-out read returns an empty string, a program that loops on `INPUT #n` should expect empty lines.

**Hex mode.** `OPEN "serial:baud:hex" AS #n` opens the port for binary protocols such as Icom CI-V and other radio CAT commands. Bytes are written and read as hex text:

| Statement | What it does in hex mode |
| --- | --- |
| `PRINT #n, "FE FE 94 E0 03 FD"` | Sends those bytes. Spaces, commas and `0x` or `&H` prefixes are allowed. No line ending is added. An odd number of digits or a non-hex character gives `BAD HEX`. At most 512 bytes in one PRINT. |
| `INPUT #n, a$` | Waits up to 5 seconds for data, then until it has been quiet for about 150 ms, and returns everything received as hex text such as `"FE FE E0 94 03 00 00 07 14 00 FD"`. |
| `RECV$(n)` | Takes everything waiting right now, as hex text. |

The port is 8 data bits, no parity, 1 stop bit. On a CI-V bus the radio echoes each request, so the reply holds the request followed by the answer. The example `civ_freq.bas` (Examples menu) reads an Icom radio's frequency this way.

**Example: read a USB GPS receiver.** It splits the `$GPGGA` sentence at the commas, converts the degrees-and-minutes fields to decimal degrees and prints the position with its Maidenhead locator. It has been checked here against sample sentences and not against a live receiver.

```
10 REM  Read GPS sentences from a USB serial GPS receiver
20 OPEN "serial:9600:crlf" AS #1
30 PRINT "Reading... press Stop to quit"
40 DO
50   INPUT #1, L$
60   IF LEFT$(L$, 6) = "$GPGGA" OR LEFT$(L$, 6) = "$GNGGA" THEN GOSUB 100
70 LOOP
80 END
100 REM  $GPGGA,time,lat,N,lon,E,fix,...
110 P = 0 : DIM F$(8)
120 FOR I = 0 TO 8
130   Q = INSTR(MID$(L$, P + 1), ",")
140   IF Q = 0 THEN F$(I) = MID$(L$, P + 1) : GOTO 160
150   F$(I) = MID$(L$, P + 1, Q - 1) : P = P + Q
160 NEXT I
170 IF VAL(F$(6)) = 0 THEN PRINT "No fix yet" : RETURN
180 LA = INT(VAL(F$(2)) / 100) + (VAL(F$(2)) - INT(VAL(F$(2)) / 100) * 100) / 60
190 LO = INT(VAL(F$(4)) / 100) + (VAL(F$(4)) - INT(VAL(F$(4)) / 100) * 100) / 60
200 IF F$(3) = "S" THEN LA = -LA
210 IF F$(5) = "W" THEN LO = -LO
220 PRINT USING "Lat ##.#####  Lon ###.#####  "; LA; LO; : PRINT LOC$(LA, LO)
230 RETURN
```

## 8. Errors and limits

When a program fails, the output shows `?MESSAGE IN line`, where line is the line number (numbered programs) or the file line (labelled programs). A message with no line means the problem was found before the program started.

### 8.1 Error messages

| Message | Cause |
| --- | --- |
| `SYNTAX ERROR` | The statement is not valid: a misspelt keyword, a missing bracket or comma, a stray character, or extra text after a complete statement. |
| `TYPE MISMATCH` | Text where a number is needed or the reverse: `X$ = 5`, `"a" + 1`, comparing a number with text, a bad `INPUT #` value, or a PRINT USING pattern that does not match its value. |
| `DIVISION BY ZERO` | `/` or `MOD` with a zero right-hand side. |
| `BAD SUBSCRIPT` | An array index outside its size, the wrong number of indexes, or a bad `DIM`. |
| `OUT OF MEMORY` | An array above 4,000,000 elements, more than 500 nested `GOSUB` calls, or functions nested more than 100 deep. |
| `STRING TOO LONG` | A string over 5,000,000 characters, or a `SPACE$`, `STRING$`, `TAB` or `SPC` count over 1,000,000. |
| `UNDEFINED LINE n` | `GOTO`, `GOSUB`, `THEN` or `ON` points at a line number that does not exist. |
| `UNDEFINED LABEL name` | A label name that is not in the program. |
| `UNDEFINED FUNCTION FNx` | A call to a user function that has no `DEF FN`. |
| `WRONG NUMBER OF ARGUMENTS` | A user function called with the wrong number of values. |
| `RETURN WITHOUT GOSUB` | `RETURN` with no subroutine to return to. |
| `NEXT WITHOUT FOR` | `NEXT` with no matching `FOR`. |
| `WEND WITHOUT WHILE` `LOOP WITHOUT DO` | A loop end with no loop start. |
| `WEND NOT FOUND` `LOOP NOT FOUND` | A `WHILE` or `DO` whose end is missing. |
| `EXIT NOT IN LOOP` | `EXIT DO` or `EXIT WHILE` outside a loop of that kind. |
| `OUT OF DATA` | `READ` has used every `DATA` value. |
| `ILLEGAL FUNCTION CALL` | A value out of range, such as `SCREEN 0,0` or a coordinate beyond one million. |
| `LINE WITHOUT NUMBER: ...` | Some lines have numbers and others do not. The message shows the first line without one. |
| `BAD PLAY STRING` `PLAY STRING TOO LONG` | A PLAY command is not valid, or the tune has over 2,000 notes or 120 seconds. |
| `NO GRAPHICS HERE` | A graphics statement in an environment with no canvas. |
| `BAD FILE NAME` | A path that is empty, contains `..`, starts with `System` or is too long. |
| `FILE NOT FOUND` | `KILL` or `OPEN ... FOR INPUT` on a file that is not in the vault. |
| `FILE NOT OPEN` `FILE ALREADY OPEN` `TOO MANY FILES` | A channel number that is not open, one opened twice, or more than four channels. |
| `BAD FILE MODE` | Reading from a file opened for output, writing to one opened for input, or `RECV$` on a file. |
| `INPUT PAST END` | `INPUT #` or `LINE INPUT #` after the last line of a file. |
| `FILE TOO LARGE` | A file or image larger than 8,000,000 characters or bytes. |
| `NO FILE ACCESS HERE` `NO SERIAL SUPPORT HERE` | The program is running somewhere without file or serial access. |
| `VAULT LOCKED` | You declined to unlock or open a vault when the program needed one. |
| `IMAGE TOO LARGE` | An image over 16 megapixels. |
| `TOO MANY RUN/CHAIN` | More than 50 `RUN` or `CHAIN` jumps in one run. |
| `BREAK` | You pressed Stop or Esc. |
| `STOPPED` | You pressed Stop while the program was waiting for `INPUT`. |

Messages from the browser itself, for example a serial port that was refused, appear in upper case in the same form.

### 8.2 Limits

| Item | Limit |
| --- | --- |
| Canvas size | 1 to 1024 wide, 1 to 768 high |
| Array size | 4,000,000 elements |
| Text length | 5,000,000 characters |
| Open channels | 4, files and serial ports together |
| File size | 8,000,000 characters or bytes |
| `GOSUB` depth | 500 |
| User function depth | 100 |
| `RUN` or `CHAIN` jumps | 50 per run |
| `SLEEP` | 5,000 ms per statement |
| `SOUND` | 20 to 20,000 Hz, up to 10,000 ms |
| `PLAY` string | 2,000 notes, 120 seconds |
| Text output kept | The last 150,000 characters |
| Image | 16 megapixels |

There is no `ON ERROR`. An error always ends the program.

## 9. Example programs

Each program below runs as written. Type it into BASIC, or save it as a `.bas` file in a vault `Tools/` folder to run it from the Tools app. Larger examples appear in earlier sections: the bouncing ball (5.4), Morse code (6.2), the radio log (7.2), `CHAIN` (7.3) and the GPS reader (7.4). The SHTF OS repository also contains `examples/invaders.bas`, a complete game.

### 9.1 Guess the number

This is the sample that BASIC opens with. It uses `RND`, `FOR`, `INPUT` and a one-line `IF .. THEN .. ELSE`.

```
10 REM  Guess the number
20 PRINT "I am thinking of a number from 1 to 100"
30 LET N = INT(RND(1) * 100) + 1
40 FOR T = 1 TO 7
50   INPUT "Your guess"; G
60   IF G = N THEN PRINT "Correct in "; T; " tries!" : END
70   IF G < N THEN PRINT "Too low" ELSE PRINT "Too high"
80 NEXT T
90 PRINT "Out of guesses. It was "; N
```

### 9.2 Times table

`PRINT USING` lines the numbers up in columns.

```
10 REM  Times table with PRINT USING
20 INPUT "Table of"; N
30 FOR I = 1 TO 12
40   PRINT USING "## x ## = ###"; I; N; I * N
50 NEXT I
```

With 7 entered, the last line printed is `12 x  7 =  84`.

### 9.3 Fibonacci numbers

An array holds the series and `DEF FN` doubles a value.

```
10 REM  Fibonacci with an array and DEF FN
20 DEF FNDBL(X) = X * 2
30 DIM F(20)
40 F(0) = 0 : F(1) = 1
50 FOR I = 2 TO 20 : F(I) = F(I - 1) + F(I - 2) : NEXT I
60 FOR I = 0 TO 20 STEP 5
70   PRINT "F("; I; ") ="; F(I); "  doubled ="; FNDBL(F(I))
80 NEXT I
```

The last line printed is `F( 20 ) = 6765   doubled = 13530`. The spaces inside the brackets come from the padding that PRINT puts around numbers.

### 9.4 Prime numbers, label style

This program has no line numbers. A `'` comment starts it, and loops do the work.

```
' Prime sieve, label style (no line numbers)
DIM P(100)
FOR I = 2 TO 100 : P(I) = 1 : NEXT I
FOR I = 2 TO 10
  IF P(I) = 1 THEN FOR J = I * I TO 100 STEP I : P(J) = 0 : NEXT J
NEXT I
FOR I = 2 TO 100
  IF P(I) = 1 THEN PRINT I;
NEXT I
PRINT
```

It prints the 25 primes up to 100, from 2 to 97.

### 9.5 Text handling and subroutines

Labels name the subroutines. The program checks whether a word is a palindrome and applies a Caesar shift to a message.

```
' String handling: reverse, palindrome test, Caesar cipher
start:
  W$ = "Level"
  GOSUB reverse
  IF UCASE$(W$) = UCASE$(R$) THEN PRINT W$; " is a palindrome" ELSE PRINT W$; " is not"
  M$ = "ATTACK AT DAWN"
  K = 3
  GOSUB caesar
  PRINT "Encoded: "; C$
  END
reverse:
  R$ = ""
  FOR I = LEN(W$) TO 1 STEP -1 : R$ = R$ + MID$(W$, I, 1) : NEXT I
  RETURN
caesar:
  C$ = ""
  FOR I = 1 TO LEN(M$)
    A = ASC(MID$(M$, I, 1))
    IF A >= 65 AND A <= 90 THEN A = (A - 65 + K) MOD 26 + 65
    C$ = C$ + CHR$(A)
  NEXT I
  RETURN
```

Output:

```
Level is a palindrome
Encoded: DWWDFN DW GDZQ
```

A Caesar shift is not secure encryption. Use the Vault for anything that matters.

### 9.6 A menu

`ON .. GOSUB` picks a subroutine from a number.

```
' Menu with ON..GOSUB
top:
  CLS
  PRINT "1) Say hello"
  PRINT "2) Show the time (UTC)"
  PRINT "3) Quit"
  INPUT "Choice"; C
  ON C GOSUB hello, clock, bye
  GOTO top
hello:
  PRINT "Hello!" : SLEEP 500 : RETURN
clock:
  PRINT DATE$; " "; TIME$ : SLEEP 500 : RETURN
bye:
  PRINT "Goodbye" : END
```

An out-of-range choice does nothing, and the menu is shown again.

### 9.7 DATA, READ and RESTORE

```
10 REM  DATA / READ / RESTORE
20 DATA 12, 18, 7, 25, 9
30 S = 0 : N = 0
40 FOR I = 1 TO 5 : READ V : S = S + V : N = N + 1 : NEXT I
50 PRINT "Total"; S; " Average"; S / N
60 RESTORE
70 READ FIRST : PRINT "First value again:"; FIRST
```

Output:

```
Total 71  Average 14.2
First value again: 12
```

### 9.8 Distance and bearing between two points

The great-circle (haversine) distance and the initial bearing between two latitude and longitude pairs. It is useful with the Map app’s waypoints. Latitude and longitude are in decimal degrees, south and west negative.

```
10 REM  Great-circle distance and bearing between two points
20 DEF FNRAD(D) = D * PI / 180
30 DEF FNDEG(R) = R * 180 / PI
40 INPUT "From lat,lon"; A1, B1
50 INPUT "To   lat,lon"; A2, B2
60 P1 = FNRAD(A1) : P2 = FNRAD(A2) : DL = FNRAD(B2 - B1) : DP = P2 - P1
70 H = SIN(DP / 2) ^ 2 + COS(P1) * COS(P2) * SIN(DL / 2) ^ 2
80 D = 2 * 6371 * ATN(SQR(H) / SQR(1 - H))
90 Y = SIN(DL) * COS(P2)
100 X = COS(P1) * SIN(P2) - SIN(P1) * COS(P2) * COS(DL)
110 B = FNDEG(ATN(Y / X)) : IF X < 0 THEN B = B + 180
120 B = (B + 360) MOD 360
130 PRINT USING "Distance ####.# km"; D
140 PRINT USING "Bearing  ###.# deg"; B
```

From `54.28,-0.4` to `51.5,-0.12` it prints a distance of 309.7 km and a bearing of 176.4 degrees. The program stops with DIVISION BY ZERO if the two points are identical, exactly east or west of each other, or exactly opposite on the globe.

### 9.9 Sine wave and colour bars

```
10 REM  Sine wave and colour bars
20 SCREEN 320, 200
30 GCLS 0
40 FOR X = 0 TO 319
50   Y = 100 + 80 * SIN(X / 25)
60   PSET X, Y, 14
70 NEXT X
80 LINE 0, 100, 319, 100, 8
90 FOR C = 0 TO 15 : RECT C * 20, 180, 19, 19, C, 1 : NEXT C
100 CIRCLE 160, 100, 30, RGB(255, 128, 0), 1
110 PRINT "Done. Press Stop or close the window."
```

## 10. Tips, differences and quick reference

### 10.1 Habits that avoid most problems

- Use `SLEEP 10` or more inside any loop that waits for a key, the mouse or serial data. It keeps the browser responsive.
- Write numbers to files with `TRIM$(STR$(n))`, or the padding spaces end up in the file.
- Put text in quotes in `DATA` lines whenever it holds spaces, dots or punctuation.
- Compare `GETPIXEL` results with `RGB()` values, not with colour numbers 0 to 15.
- Variables vanish when the program ends. Keep anything you need later in a file in the vault.
- Write `DIM` for any array that needs more than 11 elements per dimension, because an undeclared array stops at index 10.
- Do not nest an `IF` with an `ELSE` inside the `THEN` of another `IF`. Use two lines.
- Start with the labelled style for anything longer than a page. Names such as `reverse:` and `caesar:` are easier to follow than line numbers.
- Test a new idea in a three-line program first. Errors name the line, so small programs are quick to fix.

### 10.2 Differences from other BASICs

If you know QBasic, GW-BASIC or a home-computer BASIC, these are the points where SHTF OS BASIC does something different or leaves a feature out.

| Topic | In SHTF OS BASIC |
| --- | --- |
| Number types | One type, double-precision. No `%`, `!` or `#` suffixes. |
| Integer division | No `\` operator. Use `INT(A / B)`. |
| `FOR` with start past end | The body still runs once. |
| Block `IF` and `SELECT CASE` | Not available. `IF` is one line. |
| `SUB` and `FUNCTION` | Not available. Use `GOSUB` and one-line `DEF FN`. |
| `EXIT FOR` | Not available. `EXIT DO` and `EXIT WHILE` are. |
| `RESTORE line` | `RESTORE` takes no line number. |
| `ON ERROR` | Not available. Any error ends the program. |
| `LOCATE`, `PEEK`, `POKE`, `INP`, `OUT` | Not available. |
| Text on the canvas | Not available. `PRINT` writes to the text area below the canvas. |
| `INSTR` start position | Not available. Two arguments only. |
| `MID$` assignment, `LEFT$` assignment | Not available. |
| `TAB` and `SPC` | Only inside `PRINT`. |
| `^` order | Left to right. `2^3^2` is 64. |
| `AND`, `OR`, `NOT` | Bitwise on 32-bit integers. |
| Multiple programs | `RUN` and `CHAIN` load `.bas` files from the vault. |
| Network | None. A program cannot make a web request. |

### 10.3 Statement quick reference

| Statement | Form | Section |
| --- | --- | --- |
| `APPEND` | Mode of `OPEN` | 7.2 |
| `BEEP` | `BEEP` | 6 |
| `CHAIN` | `CHAIN "file"` | 7.3 |
| `CIRCLE` | `CIRCLE x, y, r [, c [, fill]]` | 5.3 |
| `CLOSE` | `CLOSE [#n ...]` | 7.2 |
| `CLS` | `CLS` | 3.1 |
| `COLOR` | `COLOR c` | 5.1 |
| `DATA` | `DATA v, v ...` | 3.4 |
| `DEF FN` | `DEF FNname[(p ...)] = expr` | 3.4 |
| `DIM` | `DIM a(n [, n]) [, ...]` | 2.3 |
| `DO` .. `LOOP` | `DO [WHILE or UNTIL c]` .. `LOOP [WHILE or UNTIL c]` | 3.3 |
| `END` | `END` | 3.2 |
| `EXIT` | `EXIT DO` or `EXIT WHILE` | 3.3 |
| `FILES` | `FILES ["prefix"]` | 7.2 |
| `FOR` .. `NEXT` | `FOR v = a TO b [STEP s]` .. `NEXT [v]` | 3.3 |
| `GCLS` | `GCLS [c]` | 5.1 |
| `GOSUB` .. `RETURN` | `GOSUB target` .. `RETURN` | 3.2 |
| `GOTO` | `GOTO target` | 3.2 |
| `IF` | `IF c THEN stmts [ELSE stmts]` | 3.2 |
| `INPUT` | `INPUT ["prompt";] v [, v]` and `INPUT #n, v` | 3.1, 7.2 |
| `KILL` | `KILL "file"` | 7.2 |
| `LET` | `[LET] v = expr` | 3.4 |
| `LINE` | `LINE x1, y1, x2, y2 [, c]` | 5.3 |
| `LINE INPUT` | `LINE INPUT ["prompt";] s$` and `LINE INPUT #n, s$` | 3.1, 7.2 |
| `LOADIMG` | `LOADIMG "file" [, x, y [, w, h]]` | 5.6 |
| `ON` | `ON n GOTO t, t ...` and `ON n GOSUB t, t ...` | 3.2 |
| `OPEN` | `OPEN "file" FOR mode AS #n` and `OPEN "serial:baud[:eol]" AS #n` | 7.2, 7.4 |
| `PAINT` | `PAINT x, y [, c]` | 5.3 |
| `PLAY` | `PLAY "string"` | 6.1 |
| `PRINT` | `PRINT [#n,] [USING fmt;] items` | 3.1 |
| `PSET` | `PSET x, y [, c]` | 5.3 |
| `RANDOMIZE` | `RANDOMIZE [seed]` | 3.5 |
| `READ` | `READ v [, v ...]` | 3.4 |
| `RECT` | `RECT x, y, w, h [, c [, fill]]` | 5.3 |
| `REM` or `'` | Comment | 2.6 |
| `RESTORE` | `RESTORE` | 3.4 |
| `RUN` | `RUN "file"` | 7.3 |
| `SAVEIMG` | `SAVEIMG "file"` | 5.6 |
| `SCREEN` | `SCREEN w, h` | 5.1 |
| `SLEEP` | `SLEEP ms` | 3.5 |
| `SOUND` | `SOUND hz, ms [, volume]` | 6 |
| `STOP` | `STOP` | 3.2 |
| `SWAP` | `SWAP a, b` | 3.4 |
| `WHILE` .. `WEND` | `WHILE c` .. `WEND` | 3.3 |

### 10.4 Reserved words

These words cannot be used as variable names or labels:

```
AND APPEND AS BEEP CHAIN CIRCLE CLOSE CLS COLOR DATA DEF DIM DO ELSE END EXIT
FILES FOR GCLS GOSUB GOTO IF INPUT KILL LET LINE LOADIMG LOOP MOD NEXT NOT ON
OPEN OR OUTPUT PAINT PLAY PRINT PSET RANDOMIZE READ RECT REM RESTORE RETURN RUN
SAVEIMG SCREEN SLEEP SOUND STEP STOP SWAP THEN TO UNTIL USING WEND WHILE XOR
```

Function names such as `LEN`, `RND`, `TIMER` and `INKEY$` are not reserved, but giving a variable one of those names leads to confusing results, so avoid them. Names that start with `FN` are for user functions.

### 10.5 Function quick reference

```
Numbers   ABS ATN COS EXP FIX INT LOG PI RND SGN SIN SQR TAN TIMER
Text      ASC CHR$ HEX$ INSTR LCASE$ LEFT$ LEN MID$ REPLACE$ RIGHT$ SPACE$
          STR$ STRING$ TRIM$ UCASE$ VAL
Time/geo  DATE$ TIME$ LOC$
Input     INKEY$ MOUSEB MOUSEX MOUSEY
Graphics  BLUE GETPIXEL GREEN IMGH IMGW RED RGB SCRH SCRW
Files     EOF EXISTS RECV$
In PRINT  SPC TAB
```

### 10.6 Sources

This reference was written from the SHTF OS 0.10.0 source and user guide. Each example program was run against the interpreter code.

- SHTF OS repository: [github.com/forshaws/shtf-os](https://github.com/forshaws/shtf-os)
- Interpreter: `src/apps/basic.js`
- User guide, section 6.8 BASIC: `docs/USER_GUIDE.md`
- Example game: `examples/invaders.bas`
