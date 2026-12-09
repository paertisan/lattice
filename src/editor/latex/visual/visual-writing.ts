/**
 * What writing mode (latex-writing-mode.ts) adds to a .tex file's Visual
 * page, where the stylesheet beside this file sets the type:
 *
 * - Sentence focus: the sentence the caret is in keeps its ink, a mark the
 *   stylesheet reads; everything else on the page goes quiet. A caret that
 *   moves into another sentence eases the ink across; typing never does.
 * - Typewriter scrolling: the line being written stays in the middle of the
 *   pane, gliding there on the same critically damped spring as the Markdown
 *   editor's typewriter mode (markdown/engine/typewriter.ts, whose few lines
 *   of arithmetic are repeated here so this chunk never loads that editor).
 *   It waits while the pointer is down, and a wheel or a press stops a glide.
 *   Only the caret's own moves glide: when the page moves under the line (a
 *   block above it laid out at another height) the line is put back at once.
 * - A word count under the page, following the document as it is typed, or
 *   the selection's words while there is one.
 *
 * All of it is part of Visual mode's extension and idle outside writing mode.
 */
import { Prec, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, showPanel, type DecorationSet, type Panel, type ViewUpdate } from "@codemirror/view";
import { msg } from "@lingui/core/macro";
import { spring } from "../../../components/ui/motion-values";
import { i18n } from "../../../i18n";
import { latexVisualDataChanged } from "../latex-visual-switch";
import { subscribeWritingMode, writingMode } from "../latex-writing-mode";
import { preambleOf } from "./visual-environments";
import { countWords, sentenceAt } from "./writing-sentence";
import { scoreEditing } from "./visual-score-editor";
import "./latex-writing.css";

/** Writing mode turned on or off in this window. */
const writingChanged = StateEffect.define<boolean>();

/**
 * The marks of a sentence the caret just moved into have been on the page
 * for the length of their ease: they settle to the plain mark, which has no
 * transition, so nothing that redraws the line later (typing, a figure
 * arriving) can start the ease again.
 */
const inkSettled = StateEffect.define<null>();

type Range = { from: number; to: number };
type WritingState = {
  on: boolean;
  sentence: DecorationSet;
  /** The sentence in ink. */
  range: Range | null;
  /** The ink is easing from one sentence to another (`inkSettled` ends it). */
  easing: boolean;
};

// Inclusive, so the mark also wraps a note's number drawn at the sentence's very end.
const now = Decoration.mark({ class: "lx-write-now", inclusive: true });
/** The sentence the caret moved into, while its ink eases in, and the one it left, while its ink eases out (latex-writing.css). */
const arriving = Decoration.mark({ class: "lx-write-now lx-write-in", inclusive: true });
const leaving = Decoration.mark({ class: "lx-write-was", inclusive: true });
/** How long the easing marks stay: the moderate tier, which the stylesheet runs them on, and a frame or two. */
const INK_EASE_MS = spring.moderate.duration * 1000 + 40;

/** How many lines a paragraph is read through, each way from the caret. */
const PARAGRAPH_REACH = 60;
/** Lines that are never part of a paragraph of prose around them. */
const ALONE = /^\s*\\(?:begin|end|(?:sub){0,2}section|chapter|part|paragraph|caption|input|include|printbibliography|maketitle)(?![A-Za-z])/;
/** Lines a paragraph starts at. */
const STARTS = /^\s*\\item(?![A-Za-z])/;

/** The paragraph of source around `position`: whole lines up to a blank or structural one. */
function paragraphAround(state: EditorState, position: number): { from: number; to: number } | null {
  const line = state.doc.lineAt(position);
  if (!line.text.trim()) return null;
  let first = line;
  let last = line;
  if (ALONE.test(line.text)) return { from: line.from, to: line.to };
  for (let steps = 0; steps < PARAGRAPH_REACH && first.number > 1 && !STARTS.test(first.text); steps++) {
    const previous = state.doc.line(first.number - 1);
    if (!previous.text.trim() || ALONE.test(previous.text)) break;
    first = previous;
  }
  for (let steps = 0; steps < PARAGRAPH_REACH && last.number < state.doc.lines; steps++) {
    const next = state.doc.line(last.number + 1);
    if (!next.text.trim() || ALONE.test(next.text) || STARTS.test(next.text)) break;
    last = next;
  }
  return { from: first.from, to: last.to };
}

/** The sentence the caret is in; none in the folded preamble or on a blank line. */
function sentenceRange(state: EditorState): Range | null {
  const { head } = state.selection.main;
  const preamble = preambleOf(state);
  if (preamble && head <= preamble.to) return null;
  const paragraph = paragraphAround(state, head);
  if (!paragraph) return null;
  const sentence = sentenceAt(state.sliceDoc(paragraph.from, paragraph.to), head - paragraph.from);
  return sentence && sentence.to > sentence.from ? { from: paragraph.from + sentence.from, to: paragraph.from + sentence.to } : null;
}

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const sameRange = (a: Range | null, b: Range | null) => a === b || (a !== null && b !== null && a.from === b.from && a.to === b.to);

/** The sentence at rest: its mark alone, which nothing eases. */
function resting(on: boolean, state: EditorState): WritingState {
  const range = on ? sentenceRange(state) : null;
  return { on, range, easing: false, sentence: range ? Decoration.set([now.range(range.from, range.to)]) : Decoration.none };
}

const writing = StateField.define<WritingState>({
  create: (state) => resting(writingMode(), state),
  update(value, transaction) {
    let { on } = value;
    let settled = false;
    for (const effect of transaction.effects) {
      if (effect.is(writingChanged)) on = effect.value;
      else if (effect.is(inkSettled)) settled = true;
    }
    if (on === value.on && !transaction.docChanged && !transaction.selection && !(settled && value.easing)) return value;
    // Typing, the mode itself changing, or an ease that has run its length: the sentence as it rests.
    if (!on || !value.on || transaction.docChanged || settled) return resting(on, transaction.state);
    // The caret moved and nothing was typed, so the old positions still stand.
    const range = sentenceRange(transaction.state);
    if (sameRange(range, value.range)) return value;
    if (reducedMotion()) return resting(on, transaction.state);
    const marks = [];
    if (value.range) marks.push(leaving.range(value.range.from, value.range.to));
    if (range) marks.push(arriving.range(range.from, range.to));
    return { on, range, easing: true, sentence: Decoration.set(marks, true) };
  },
  provide: (self) => [
    // After the page's own decorations: a mark wraps the widgets (symbols, chips, a note's number) of the
    // sets that come before its own, so the sentence's ink reaches what is drawn inside it.
    Prec.lowest(EditorView.decorations.from(self, (value) => value.sentence)),
    EditorView.editorAttributes.from(self, (value): Record<string, string> => (value.on ? { class: "lx-writing" } : {})),
    showPanel.from(self, (value) => (value.on ? wordCountPanel : null)),
  ],
});

/** Whether the notes and numbers of writing mode are drawn in `state`. */
export const isWriting = (state: EditorState): boolean => state.field(writing, false)?.on ?? false;

/** The spring's natural frequency, per second: settled in about a quarter of a second. */
const STIFFNESS = 22;
type Glide = { position: number; velocity: number };

/** One step of a critically damped spring towards `target` over `dt` seconds (exact, so a slow frame never overshoots). */
function glideStep({ position, velocity }: Glide, target: number, dt: number): Glide {
  const offset = position - target;
  const decay = Math.exp(-STIFFNESS * dt);
  const slope = velocity + STIFFNESS * offset;
  return { position: target + (offset + slope * dt) * decay, velocity: (velocity - STIFFNESS * slope * dt) * decay };
}

/** Where the caret is: its source line, and how far down that line's box it sits. */
export type CaretPlace = { from: number; within: number };

/**
 * How much of a move of the pane's aim is the page moving under the caret's
 * line, not the caret moving. A caret still in its source line has moved by
 * what its place inside the line changed (a wrap, a line of a paragraph up or
 * down); the rest is the page above laid out again, which the writer did not
 * do and must not see. A caret in another line is its own move, all of it.
 */
export function reflowIn(total: number, before: CaretPlace | null, now: CaretPlace | null): number {
  if (!before || !now || before.from !== now.from) return 0;
  return total - (now.within - before.within);
}

/** The line of text the caret is in, as drawn; none beside a block (a figure, an example). */
function caretLine(view: EditorView, head: number): HTMLElement | null {
  let node: Node | null = view.domAtPos(head).node;
  while (node && node.parentNode !== view.contentDOM) node = node.parentNode;
  return node instanceof HTMLElement && node.classList.contains("cm-line") ? node : null;
}

class TypewriterView {
  private pressed = false;
  /** The caret moved while the pointer was down: the line is centred once it lifts. */
  private moved = false;
  /**
   * The pane is where the caret's line put it, so it follows that line when the
   * page reflows under it (a face arriving, an example's image, a fold). The
   * writer scrolling away lets go until the caret next moves.
   */
  private held = false;
  /** Where the caret was when the pane last aimed at it, while the pane is held to it. */
  private place: CaretPlace | null = null;
  /** An aim is waiting for the update that asked for it to end. */
  private aiming = false;
  private glide: { frame: number; state: Glide; target: number; last: number; written: number } | null = null;
  private readonly unsubscribe: () => void;
  private readonly stop = () => {
    if (this.glide) cancelAnimationFrame(this.glide.frame);
    this.glide = null;
  };
  private readonly wheel = () => {
    this.letGo();
    this.stop();
  };
  private readonly press = () => {
    this.pressed = true;
    this.moved = false;
    this.letGo();
    this.stop();
  };
  private readonly release = () => {
    if (!this.pressed) return;
    this.pressed = false;
    // A drag of the scrollbar moved no caret, and keeps the page where it was left.
    if (this.moved && isWriting(this.view.state)) this.centre();
  };

  private destroyed = false;
  /** Ends the ease of the ink between two sentences (see `inkSettled`). */
  private inkTimer = 0;

  constructor(private readonly view: EditorView) {
    this.unsubscribe = subscribeWritingMode(() => {
      // A view cannot be dispatched to inside an update, and the switch may be thrown from one.
      queueMicrotask(() => {
        if (this.destroyed || isWriting(view.state) === writingMode()) return;
        view.dispatch({ effects: [writingChanged.of(writingMode()), latexVisualDataChanged.of(null)] });
      });
    });
    view.scrollDOM.addEventListener("wheel", this.wheel, { passive: true });
    view.scrollDOM.addEventListener("pointerdown", this.press, { passive: true });
    window.addEventListener("pointerup", this.release);
    if (isWriting(view.state)) this.centre();
  }

  update(update: ViewUpdate) {
    const ink = update.state.field(writing);
    if (ink !== update.startState.field(writing)) {
      // Each move starts the wait again, so a caret running through sentences settles once, where it stops.
      window.clearTimeout(this.inkTimer);
      if (ink.easing) {
        this.inkTimer = window.setTimeout(() => {
          if (!this.destroyed) this.view.dispatch({ effects: inkSettled.of(null) });
        }, INK_EASE_MS);
      }
    }
    const on = isWriting(update.state);
    if (!on) {
      this.letGo();
      this.stop();
      return;
    }
    const turnedOn = !isWriting(update.startState);
    // While a music example's code is open the typing is in its sheet (visual-score-editor.ts): the page stays where the example is.
    if (!turnedOn && update.state.field(scoreEditing, false) != null) {
      this.letGo();
      return;
    }
    if (this.place && update.docChanged) this.place = { from: update.changes.mapPos(this.place.from, -1), within: this.place.within };
    const caretMoved = update.selectionSet || update.docChanged;
    if (caretMoved && this.pressed) this.moved = true;
    if (turnedOn || (caretMoved && !this.pressed) || (update.geometryChanged && this.held)) this.centre();
  }

  /** The writer took the page: it stays where they leave it until the caret next moves. */
  private letGo() {
    this.held = false;
    this.place = null;
  }

  /**
   * Bring the caret's line to the middle of the pane, once the update asking
   * for it has ended and before the page is next painted: a page that moved
   * under the line is then never seen out of place.
   */
  private centre() {
    this.held = true;
    if (this.aiming) return;
    this.aiming = true;
    queueMicrotask(this.aim);
  }

  private readonly aim = () => {
    this.aiming = false;
    const { view } = this;
    if (this.destroyed || !this.held || !isWriting(view.state)) return;
    const { head } = view.state.selection.main;
    const caret = view.coordsAtPos(head);
    if (!caret) return;
    const scroller = view.scrollDOM;
    const box = scroller.getBoundingClientRect();
    // What is drawn is measured in the window's pixels and the pane scrolls in its own: under the
    // interface zoom a Chromium (the app opened in a browser) counts the two apart, by this much.
    const scale = view.scaleY || 1;
    const middle = (caret.top + caret.bottom) / 2;
    const wanted = scroller.scrollTop + (middle - box.top) / scale - scroller.clientHeight / 2;
    const target = Math.max(0, Math.min(wanted, scroller.scrollHeight - scroller.clientHeight));
    const line = caretLine(view, head);
    // At either end of the page the line cannot reach the middle, and how far the aim moved says nothing about why.
    const now = line && target === wanted ? { from: view.state.doc.lineAt(head).from, within: (middle - line.getBoundingClientRect().top) / scale } : null;
    const aimed = this.glide ? this.glide.target : scroller.scrollTop;
    // A line a long glide has yet to bring into the pane moves unseen (the page between is only
    // measured as it arrives): putting it back would jolt what is on screen, so the glide just turns.
    const seen = Math.abs(aimed - scroller.scrollTop) < scroller.clientHeight / 2;
    const reflow = seen ? reflowIn(target - aimed, this.place, now) : 0;
    this.place = now;
    if (Math.abs(reflow) >= 1) {
      // The page moved, not the caret: the pane goes with it at once, a glide in flight carried along.
      if (this.glide) this.glide.state.position += reflow;
      scroller.scrollTop = this.glide ? this.glide.state.position : scroller.scrollTop + reflow;
      if (this.glide) this.glide.written = scroller.scrollTop;
    }
    this.glideTo(target);
  };

  private glideTo(target: number) {
    const scroller = this.view.scrollDOM;
    if (this.glide) {
      this.glide.target = target;
      return;
    }
    if (reducedMotion() || Math.abs(target - scroller.scrollTop) < 1) {
      scroller.scrollTop = target;
      return;
    }
    const step = (time: number) => {
      const glide = this.glide;
      if (!glide) return;
      // The pane moved by another hand (the editor keeping its place as heights change, a jump
      // to a line): the glide goes on from where that left it, and a pane still held to the caret
      // aims again from there.
      const moved = scroller.scrollTop - glide.written;
      if (Math.abs(moved) > 2) {
        glide.state.position += moved;
        glide.target += moved;
        if (this.held) this.centre();
      }
      glide.state = glideStep(glide.state, glide.target, Math.min(0.05, (time - glide.last) / 1000));
      glide.last = time;
      const settled = Math.abs(glide.state.position - glide.target) < 0.5 && Math.abs(glide.state.velocity) < 8;
      scroller.scrollTop = settled ? glide.target : glide.state.position;
      glide.written = scroller.scrollTop;
      if (settled) this.glide = null;
      else glide.frame = requestAnimationFrame(step);
    };
    this.glide = {
      frame: requestAnimationFrame(step), state: { position: scroller.scrollTop, velocity: 0 }, target,
      last: performance.now(), written: scroller.scrollTop,
    };
  }

  destroy() {
    this.destroyed = true;
    window.clearTimeout(this.inkTimer);
    this.stop();
    this.unsubscribe();
    this.view.scrollDOM.removeEventListener("wheel", this.wheel);
    this.view.scrollDOM.removeEventListener("pointerdown", this.press);
    window.removeEventListener("pointerup", this.release);
  }
}

/** How long typing rests before the words are counted again. */
const COUNT_DELAY_MS = 300;

function wordsLabel(count: number): string {
  const words = count.toLocaleString(i18n.locale);
  return count === 1 ? i18n._(msg`1 word`) : i18n._(msg`${words} words`);
}

/** The count under the page: the document's words, or the selection's of the document's. */
function wordCountPanel(view: EditorView): Panel {
  const dom = document.createElement("div");
  dom.className = "lx-writing-status";
  let timer = 0;
  let total = -1;
  const draw = (state: EditorState, recount: boolean) => {
    if (recount || total < 0) total = countWords(state.doc.toString());
    const { main } = state.selection;
    const selected = main.empty ? 0 : countWords(state.sliceDoc(main.from, main.to));
    const whole = wordsLabel(total);
    const part = selected.toLocaleString(i18n.locale);
    dom.textContent = selected ? i18n._(msg`${part} of ${whole}`) : whole;
  };
  draw(view.state, true);
  return {
    dom,
    update(update) {
      if (!update.docChanged && !update.selectionSet) return;
      const recount = update.docChanged;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => draw(view.state, recount || total < 0), COUNT_DELAY_MS);
      if (recount) total = -1;
    },
    destroy: () => window.clearTimeout(timer),
  };
}

/** Writing mode's part of Visual mode: see the note at the top. */
export function visualWriting(): Extension {
  return [writing, ViewPlugin.fromClass(TypewriterView)];
}
