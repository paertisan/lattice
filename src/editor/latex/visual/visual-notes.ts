/**
 * The notes of a document, counted as LaTeX numbers them, for writing mode
 * (visual-writing.ts): a `\footnote`, and in a document whose citations are
 * footnotes (biblatex-chicago's notes style, `autocite=footnote`, a verbose
 * style) an `\autocite` or `\footcite` too, each draw as their number.
 *
 * The count is read from the whole body, once per version of the document. A
 * very long document is left uncounted and its notes draw as a plain mark.
 */
import type { EditorState, Text } from "@codemirror/state";
import { FIGURE_ENVIRONMENTS } from "./visual-symbols";

/** Past this length a document's notes are not counted on every keystroke. */
const COUNTED_LENGTH = 600_000;

const FOOTNOTE = /\\footnote\*?(?![A-Za-z@])/g;
const NOTES = /\\(?:footnote|[Aa]utocites?|[Ff]ootcites?|footfullcite|[Ss]martcites?)\*?(?![A-Za-z@])/g;
/** Citation commands that print a footnote in a notes style. */
const NOTE_CITATION = /^(?:[Aa]utocites?|[Ff]ootcites?|footfullcite|[Ss]martcites?)$/;
/** A preamble that makes `\autocite` a footnote. */
const NOTES_STYLE = /\\usepackage\s*\[[^\]]*\bnotes\b[^\]]*\]\s*\{biblatex-chicago\}|\bautocite\s*=\s*footnote\b|\bstyle\s*=\s*\{?verbose/;
const FLOAT_DECLARATION = /\\(?:DeclareFloatingEnvironment\s*(?:\[[^\]]*\])?|newfloat)\s*\{([A-Za-z]+)\}/g;

/** How far into a document its `\\begin{document}` is looked for. */
const PREAMBLE_REACH = 60_000;

type Notes = { citations: boolean; begin: number; floats: ReadonlySet<string>; positions?: number[] | null };
const cache = new WeakMap<Text, Notes>();

function read(state: EditorState): Notes {
  const cached = cache.get(state.doc);
  if (cached) return cached;
  const head = state.sliceDoc(0, Math.min(state.doc.length, PREAMBLE_REACH));
  const begin = head.indexOf("\\begin{document}");
  // Without a `\begin{document}` here (a chapter file) nothing says how citations print: only footnotes count.
  const preamble = begin < 0 ? "" : head.slice(0, begin).replace(/(^|[^\\])%.*$/gm, "$1");
  const declared = [...preamble.matchAll(FLOAT_DECLARATION)].map((match) => match[1]);
  const floats = declared.length ? new Set([...FIGURE_ENVIRONMENTS, ...declared, ...declared.map((name) => `${name}*`)]) : FIGURE_ENVIRONMENTS;
  const notes: Notes = { citations: NOTES_STYLE.test(preamble), begin, floats };
  cache.set(state.doc, notes);
  return notes;
}

/** Where each note's command starts, in order; read when a note is first numbered. */
function positionsOf(state: EditorState): number[] | null {
  const notes = read(state);
  if (notes.positions !== undefined) return notes.positions;
  if (state.doc.length > COUNTED_LENGTH) return (notes.positions = null);
  const text = state.doc.toString();
  const positions: number[] = [];
  for (const match of text.matchAll(notes.citations ? NOTES : FOOTNOTE)) {
    if (match.index < notes.begin) continue;
    // A note in a comment prints nothing.
    const line = text.slice(text.lastIndexOf("\n", match.index) + 1, match.index);
    if (!/(?:^|[^\\])%/.test(line)) positions.push(match.index);
  }
  return (notes.positions = positions);
}

/** Whether `command` prints a footnote in this document. */
export function isNoteCitation(state: EditorState, command: string): boolean {
  return NOTE_CITATION.test(command) && read(state).citations;
}

/** The number of the note whose command starts at `position`; null where notes are not counted. */
export function noteNumber(state: EditorState, position: number): number | null {
  const positions = positionsOf(state);
  if (!positions) return null;
  let low = 0;
  let high = positions.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (positions[middle] < position) low = middle + 1;
    else high = middle;
  }
  return positions[low] === position ? low + 1 : null;
}

/**
 * The floats Visual mode draws in this document: its own list, and the ones
 * the preamble declares (`\DeclareFloatingEnvironment{example}`, newfloat's
 * way to number music examples apart from figures). A declared `example` is
 * a float here, where elsewhere it is a theorem-like block.
 */
export function floatEnvironments(state: EditorState): ReadonlySet<string> {
  return read(state).floats;
}
