# Writing

## The editor

A `.tex` file opens in the source editor, with completion and diagnostics as you type. Above it, switch between:

- **Source**: the LaTeX as written.
- **Visual**: the same file with headings, emphasis, equations, lists and figures drawn in place. You still edit the same text; switch back any time.

The choice applies to every `.tex` file and is remembered; it is also in the ⋯ menu above the editor.

![main.tex in Visual mode, with the title and abstract drawn in place](images/en-visual.webp)

### Writing mode

**Writing mode** (`⌘⇧Y`, or **Writing mode** in the command palette) is for the hours when you only write. It is [focus mode](workspaces.md) with the `.tex` file in Visual, set like a sheet in a typewriter:

- The page is one narrow column in a writer's monospace (iA Writer Duo), with no line numbers, tabs, panels or status bar. The preamble stays folded, and the title bar keeps only the document's name; its controls come back under the pointer.
- **Sentence focus**: the sentence you are in keeps its ink and the rest of the page goes quiet.
- **Typewriter scrolling**: the line you are writing stays in the middle of the window.
- **Notes are numbers.** A `\footnote`, and in a document whose citations print as footnotes (biblatex-chicago's notes style, `autocite=footnote`) an `\autocite` or `\footcite`, draws as its raised number, counted as LaTeX will count it. Rest the pointer on one for the source it cites; move the caret into it to edit its source (`\autocite[311]{kerman1980}`).
- **Music examples and figures** sit in the text where they will print, without a box. A [music example](#writing-about-music) written in the paper is as quiet as the text around it until you look at it; click it for its code. A figure's **Edit drawing** button opens what it was made from.
- A word count under the page follows the document as you type, or counts the selection.

`⌘⇧Y` or `Esc` leaves, and Source or Visual comes back as you had it. Outside writing mode nothing changes.

Useful while writing:

- **Format keys**: `⌘B` bold, `⌘I` emphasis, `⌘⇧M` inline math, `⌘/` comment a line, `⌘⌥E` wrap in an equation, `⌘⇧E` wrap in an environment, `⌘⌥I` an itemize list, `⌘⌥M` math symbols. The full list is in **Keyboard shortcuts** (`⌘?`).
- **Find and replace**: `⌘F` in the file, `⌘⇧F` in the whole project.
- **Go to**: `⌘P` opens any file, `⌘G` a line, `⌘⇧O` a section or label.
- **Outline**: the marks at the right edge of the editor stand for the document's sections; rest the pointer on them for an **Outline** list with each section's number, title and PDF page, and click one to go there. The PDF toolbar's **Outline** button lists the same sections.
- **Citations**: `⌘⌥K` shows the card of the reference whose `\cite` key the cursor is on. See [Citations and papers](citations.md).
- Markdown notes, spreadsheets, HTML pages, slides and [boards](boards.md) live in the same project and open in their own editors. Typst documents have [a page of their own](typst.md).
- **Code files**: Python, TypeScript, JavaScript, Rust, Go, C and C++, Java, R, Lua, shell scripts, YAML, TOML, JSON, Makefiles, Dockerfiles, CSS, HTML, BibTeX and LilyPond scores open with syntax highlighting. A fenced code block in a Markdown note is highlighted in the same languages and in the same colors as a file of that language, from the [code theme](plugins-and-themes.md#code-themes).
- **Markdown tables**: drag a column border in the visual editor to resize the column, or double-click it to fit the column to its content. Drag a row's bottom border to make the row taller, or double-click it to give the row its content's height again. Widths and heights are remembered for the next time you open the file, and the `.md` file itself stays plain Markdown.
- **Writing in the Markdown editor**: in **Settings › Editor & builds**, **Typewriter mode** keeps the line you are writing in the middle of the pane (the command palette's **Turn on typewriter mode** switches it too), and **Smart punctuation** curls the quotes you type and turns `--`, `---` and `...` into an en dash, an em dash and an ellipsis, leaving code and math as typed; **Backspace** right after a change gives the plain characters back. Both are off until you turn them on. In the native Lattice, misspellings get macOS's red underline while **Check spelling** is on, and macOS never corrects a word for you. The caret glides to where an arrow key or a click puts it and fades gently instead of blinking; with **Reduce motion** on in macOS it stays still. Chinese and Japanese text gets a thin space next to Latin letters and digits, and the first of two punctuation marks in a row is set at half width, drawn only, so the file keeps exactly what you typed.
- **Spreadsheets**: Control-click or right-click opens a cell's menu; `⌘`-click adds another range to the selection.

Lattice saves as you type. The status bar shows the line and column, whether the file is saved, and the word count.

## Writing about music

**New project** has a **Music article, Chicago style** template: a 12 pt article that cites in Chicago's notes and bibliography through `biblatex-chicago`, numbers its music examples as **Example 1**, **Example 2** apart from the figures, and sets accidentals and meters in running text (`B\fl{}`, `\musMeter{3}{4}`). `\autocite[31]{key}` puts the citation in a footnote, in full the first time and shortened after; for author-date, change `notes` to `authordate` in the preamble. It builds with LuaLaTeX and biber.

A music example is [LilyPond](https://lilypond.org) code written in the paper, in a `lilypond` environment that `lyluatex` engraves as the paper builds:

```latex
\begin{example}
\centering
\begin{lilypond}
\relative c'' { \time 3/4 r4 bes2~ | bes4 a2 | g2. }
\end{lilypond}
\caption{The opening phrase.}
\label{ex:opening}
\end{example}
```

In Visual and Writing mode the example is the music itself, drawn where it will print, at the staff size and line width the PDF will have. A few notes sit in a line of text the same way: `\lilypond{c'4 e' g'}`.

- **Click an example**, or press `⌘↩` with the caret beside it, and its code opens on a sheet under it. Typing there is typing in the paper: the music is engraved again as you pause, and `⌘Z` undoes it with the rest of your writing. `Esc` or `⌘↩` puts the sheet away and the caret is where you left it.
- **When LilyPond cannot engrave the code**, the last good music stays, dimmed, and the sheet's one line says what is wrong and on which line. Click it to go there.
- **What the examples share** (a house style, your own commands) goes in a file such as `figures/common.ily` that each example starts with: `\include "figures/common.ily"`. Options go on the environment or on the package, as in `\begin{lilypond}[staffsize=16]` or `\usepackage[staffsize=18]{lyluatex}`; see `texdoc lyluatex`.

LilyPond runs your code to engrave it, in the editor and in the build, so both wait for **Allow shell escape** in the project's settings; until it is on, the example says so in place and the build stops with a notice. LilyPond must be installed (`brew install lilypond`), and the project must build with LuaLaTeX. Read an example someone else wrote before you turn the setting on.

A music example can also be a score kept in the project as a `.ly` file, which suits one you engrave elsewhere or use in more than one paper:

1. Make a new file such as `figures/opening.ly`. It starts as a bar to write over, and opens in the editor with LilyPond highlighting.
2. Right-click it in the Project panel and choose **Use as music example**. Lattice engraves the score, cropped to the music, and puts it at the cursor in the LaTeX file you were last in, as an example with its caption and label to fill in.
3. Edit the score and it is engraved again when it saves. That happens on its own once **Allow shell escape** is on in the project's settings; otherwise a notice offers **Update figure**. `⌘`-double-click an example in the PDF, or press its **Edit drawing** button in Visual mode, to open its score: in Frescobaldi when it is installed, where the music is engraved beside the text as you write it, and otherwise in Lattice's own editor. Saving in either engraves the example here again.

The score needs only the music: Lattice sets the staff size, removes the indent and the tagline, and crops the page. Anything the score sets itself replaces those. LilyPond must be installed (`brew install lilypond`). A score can run code as it is engraved, so read one that someone else wrote before you update it.

## Select text to work on it

Selecting text in the editor shows a small toolbar: **Proofread** (`⌘⌥P`), **Polish**, **Rewrite with an instruction** and **Annotate**. The first three ask the Agent for an edit with a reason for each change, which you accept or reject in place; **Annotate** leaves a note for later. See [The Agent](agent.md#work-with-it).

In a `.tex` file's **Visual** view, selecting text shows a formatting toolbar instead: **Bold**, **Italic**, **Underline**, **Strikethrough** and **Quote**. A format already applied shows as pressed, and pressing it again takes it off. It doesn't show for a selection that crosses a paragraph, a command, an environment or math, and **Escape** puts it away.

The PDF beside your source, and jumping between the two, are on [Building and fixing errors](building.md#the-pdf-beside-your-source).
