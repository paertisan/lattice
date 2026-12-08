/**
 * The sentence a writer is in, read from a paragraph of LaTeX source: what
 * writing mode keeps in full ink (visual-writing.ts). A sentence ends at its
 * closing punctuation, the quotes and brackets that close with it, and the
 * notes hung on it (`\autocite[311]{kerman1980}`, `\footnote{…}`), which
 * print as a number after the full stop.
 *
 * A heuristic for prose, not a parser: it knows the abbreviations a paper on
 * music is full of ("op. 19", "mm. 4–7", "cf.") and a name's initials, and
 * never ends a sentence inside math, a comment or a note's own text.
 */

export type Sentence = { from: number; to: number };

/** Words whose full stop does not end a sentence, without it and in lower case. */
const ABBREVIATIONS = new Set([
  "e.g", "i.e", "cf", "viz", "vs", "ca", "c", "p", "pp", "n", "nn", "f", "ff", "vol", "vols", "no", "nos", "op", "opp",
  "ed", "eds", "trans", "m", "mm", "mvt", "mvts", "ex", "exx", "fig", "figs", "ch", "chs", "sec", "ibid", "esp",
  "dr", "mr", "mrs", "ms", "prof", "st", "fr", "jr", "sr",
]);

/** Commands that hang a note on the text before them: their arguments are not the sentence's own words. */
const NOTE_COMMAND = /^(?:footnote(?:mark|text)?|[A-Za-z]*cite[A-Za-z]*|label)$/;

const TERMINAL = ".!?…";
const CLOSERS = "\"'”’)]}";
const OPENERS = "\"'“‘([`\\{";

/** The offset past the command at `at` (a backslash) and, for a note, its arguments. */
function pastCommand(text: string, at: number): { end: number; note: boolean } {
  let end = at + 1;
  while (end < text.length && /[A-Za-z@]/.test(text[end])) end++;
  // `\.`, `\ `, `\%`: a control symbol is the backslash and one character.
  if (end === at + 1) return { end: Math.min(text.length, at + 2), note: false };
  const name = text.slice(at + 1, end);
  if (!NOTE_COMMAND.test(name)) return { end, note: false };
  if (text[end] === "*") end++;
  for (;;) {
    const open = text[end];
    const close = open === "[" ? "]" : open === "{" ? "}" : "";
    if (!close) return { end, note: true };
    let depth = 0;
    let index = end;
    for (; index < text.length; index++) {
      const character = text[index];
      if (character === "\\") index++;
      else if (character === open) depth++;
      else if (character === close && --depth === 0) break;
    }
    // An argument still being typed runs to the end of the paragraph.
    if (index >= text.length) return { end: text.length, note: true };
    end = index + 1;
  }
}

/** Whether the full stop at `at` belongs to an abbreviation or an initial. */
function abbreviates(text: string, at: number): boolean {
  const word = /[A-Za-z](?:\.?[A-Za-z])*$/.exec(text.slice(Math.max(0, at - 12), at))?.[0];
  if (!word) return false;
  return (word.length === 1 && word === word.toUpperCase()) || ABBREVIATIONS.has(word.toLowerCase());
}

/** Whether a sentence may start with `character`. */
function startsSentence(character: string): boolean {
  return OPENERS.includes(character) || (character.toLowerCase() !== character.toUpperCase() && character === character.toUpperCase());
}

/** The sentences of a paragraph, each from its first character to the end of its punctuation and notes. */
export function sentences(text: string): Sentence[] {
  const found: Sentence[] = [];
  let start = 0;
  const close = (to: number, next: number) => {
    const from = start + (/^\s*/.exec(text.slice(start, to))?.[0].length ?? 0);
    if (from < to) found.push({ from, to });
    start = next;
  };
  let index = 0;
  while (index < text.length) {
    const character = text[index];
    if (character === "\\") {
      index = pastCommand(text, index).end;
    } else if (character === "$") {
      const end = text.indexOf("$", index + 1);
      index = end < 0 ? index + 1 : end + 1;
    } else if (character === "%") {
      const end = text.indexOf("\n", index);
      index = end < 0 ? text.length : end;
    } else if (TERMINAL.includes(character)) {
      let end = index + 1;
      while (end < text.length && TERMINAL.includes(text[end])) end++;
      for (;;) {
        while (end < text.length && CLOSERS.includes(text[end])) end++;
        if (text[end] !== "\\") break;
        const command = pastCommand(text, end);
        if (!command.note) break;
        end = command.end;
      }
      let next = end;
      while (next < text.length && /\s/.test(text[next])) next++;
      const ends = next === text.length
        || (next > end && startsSentence(text[next]) && !(character === "." && end === index + 1 && abbreviates(text, index)));
      if (ends) close(end, next);
      index = Math.max(end, index + 1);
    } else {
      index++;
    }
  }
  close(text.replace(/\s+$/, "").length, text.length);
  return found;
}

/**
 * The sentence holding `offset`. Between two sentences the caret is in the
 * one about to be written, and in the one just finished while nothing
 * follows it.
 */
export function sentenceAt(text: string, offset: number): Sentence | null {
  const all = sentences(text);
  let before: Sentence | null = null;
  for (const sentence of all) {
    if (offset < sentence.from) return sentence;
    if (offset <= sentence.to) return sentence;
    before = sentence;
  }
  return before;
}

/**
 * The words a reader would count in a LaTeX document's body: prose and the
 * text of its headings, captions and footnotes, without comments, math,
 * music examples, commands, citation keys or labels. An estimate that follows typing; the
 * manuscript checklist's count is texcount's.
 */
export function countWords(source: string): number {
  const begin = source.indexOf("\\begin{document}");
  let text = begin < 0 ? source : source.slice(begin + "\\begin{document}".length);
  const end = text.lastIndexOf("\\end{document}");
  if (end >= 0) text = text.slice(0, end);
  text = text
    // A music example's code is notes, not words.
    .replace(/\\begin\s*\{lilypond\}[\s\S]*?\\end\s*\{lilypond\}|\\lilypond\s*(?:\[[^\]]*\])?\{[^{}]*\}/g, " ")
    .replace(/(^|[^\\])%.*$/gm, "$1")
    .replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g, " ")
    .replace(/\\(?:begin|end)\s*\{[^}]*\}(?:\[[^\]]*\])?/g, " ")
    .replace(/\\(?:[A-Za-z]*cite[A-Za-z]*|[A-Za-z]*ref|label|input|include|includegraphics|vspace|hspace)\*?(?:\s*\[[^\]]*\]|\{[^{}]*\})*/g, " ")
    .replace(/\\[A-Za-z@]+\*?(?:\s*\[[^\]]*\])?/g, " ")
    .replace(/\\./g, " ");
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}
