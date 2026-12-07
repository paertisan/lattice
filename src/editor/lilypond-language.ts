/* eslint-disable lingui/no-unlocalized-strings -- tokenizer: LilyPond command names and CodeMirror style names, none shown as interface text */
/**
 * LilyPond for the plain-text editor: the scores music examples are made from
 * (`.ly`) and the definitions they include (`.ily`). CodeMirror ships no
 * LilyPond mode, so this is a small stream parser of its own. It colours what
 * a writer steers by (commands, comments, strings, durations, the Scheme a
 * score embeds) and leaves pitches as plain text: note names depend on the
 * score's `\language`, and a line of them reads best uncoloured.
 */
import { LanguageSupport, StreamLanguage, type StreamParser, type StringStream } from "@codemirror/language";

type LilyPondState = {
  /** Inside `%{ … %}`, which runs over lines. */
  blockComment: boolean;
  /** Open parentheses of a `#( … )` Scheme expression, which runs over lines too. */
  schemeDepth: number;
  /** Inside a string that has not closed on its line. */
  string: boolean;
};

/** Commands that shape a score rather than mark a note: blocks, contexts and settings. */
const STRUCTURE = new Set([
  "version", "include", "language", "header", "paper", "layout", "midi", "score", "book", "bookpart",
  "new", "context", "with", "relative", "fixed", "transpose", "absolute", "repeat", "alternative", "volta",
  "override", "revert", "set", "unset", "once", "tweak", "temporary", "undo", "consists", "remove",
  "clef", "key", "time", "tempo", "partial", "bar", "tuplet", "times", "grace", "acciaccatura", "appoggiatura",
  "markup", "markuplist", "lyricmode", "lyricsto", "addlyrics", "chordmode", "drummode", "figuremode", "notemode",
  "change", "ottava", "omit", "hide", "break", "pageBreak", "noBreak", "major", "minor",
]);

/** The rest of a string, to its closing quote or the end of the line. */
function string(stream: StringStream, state: LilyPondState): string {
  while (!stream.eol()) {
    const character = stream.next();
    if (character === "\\") stream.next();
    else if (character === "\"") {
      state.string = false;
      return "string";
    }
  }
  state.string = true;
  return "string";
}

/** One token of Scheme inside `#( … )`; the expression ends with its last parenthesis. */
function scheme(stream: StringStream, state: LilyPondState): string | null {
  if (stream.eatSpace()) return null;
  const character = stream.next();
  if (character === ";") {
    stream.skipToEnd();
    return "comment";
  }
  if (character === "\"") return string(stream, state);
  if (character === "(") {
    state.schemeDepth += 1;
    return "bracket";
  }
  if (character === ")") {
    state.schemeDepth -= 1;
    return "bracket";
  }
  stream.eatWhile(/[^\s()";]/);
  return "atom";
}

const lilypondParser: StreamParser<LilyPondState> = {
  name: "lilypond",
  startState: () => ({ blockComment: false, schemeDepth: 0, string: false }),
  token(stream, state) {
    if (state.string) return string(stream, state);
    if (state.blockComment) {
      if (stream.skipTo("%}")) {
        stream.match("%}");
        state.blockComment = false;
      } else {
        stream.skipToEnd();
      }
      return "comment";
    }
    if (state.schemeDepth > 0) return scheme(stream, state);
    if (stream.eatSpace()) return null;
    if (stream.match("%{")) {
      state.blockComment = true;
      return "comment";
    }
    if (stream.peek() === "%") {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.peek() === "\"") {
      stream.next();
      return string(stream, state);
    }
    // Scheme: `#(…)` runs to its closing parenthesis; `##t`, `#'name`, `#1.5` are one word.
    if (stream.match(/^#[#'`]*\(/)) {
      state.schemeDepth = 1;
      return "bracket";
    }
    if (stream.match(/^#[#'`:]*[^\s()"{}]*/)) return "atom";
    const command = stream.match(/^\\[A-Za-z]+(?:-[A-Za-z]+)*/);
    if (command && command !== true) return STRUCTURE.has(command[0].slice(1)) ? "keyword" : "variableName.special";
    // Articulation and dynamics shorthand (`\<`, `\!`, `\(`), then the brackets that group music.
    if (stream.match(/^\\[<>!()[\]\\]/)) return "operator";
    if (stream.match("<<") || stream.match(">>") || stream.match(/^[{}<>[\]()]/)) return "bracket";
    // A duration after a pitch or rest (`c4.`, `r8`, `s1*3`), or a bare number.
    if (stream.match(/^\d+\.*(?:\*\d+(?:\/\d+)?)*/)) return "number";
    if (stream.match(/^[|~=^_-]/)) return "operator";
    // A word: pitches, rests, and names being defined.
    if (stream.match(/^[A-Za-z]+/)) return null;
    stream.next();
    return null;
  },
  languageData: {
    commentTokens: { line: "%", block: { open: "%{", close: "%}" } },
    closeBrackets: { brackets: ["(", "[", "{", "<", "\""] },
  },
};

/** LilyPond highlighting and comment toggling. */
export function lilypond(): LanguageSupport {
  return new LanguageSupport(StreamLanguage.define(lilypondParser));
}
