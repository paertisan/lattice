/**
 * The source editor's switch into Visual mode for a .tex file. The editor
 * always carries the compartment, empty in Source; Visual fills it with the
 * extension from `./visual/`, which loads on first use so Source never pays
 * for it. Filling or emptying the compartment is a reconfigure of that slot
 * alone: the document, its undo history, the selection and every other
 * extension (the linters, Overleaf's layers, comments) stay as they were, and
 * the transaction carries no change, so nothing reaches a save or sync.
 */
import { Compartment, Facet, StateEffect, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";
import { viewTransition } from "../../lib/view-transition";
import { latexView, subscribeLatexView } from "./latex-view-choice";
import type { LatexEditorLiveData } from "./latex-editor";
import type { DefinitionTarget } from "./latex-text";

/** A loaded figure image: its URL, and a PDF page's width in points where the host knows it. */
export type LoadedImage = { url: string; points?: number };

/** A loader's answer as the bare URL an image takes, or null when it holds none. */
export function imageSource(loaded: string | LoadedImage | null): string | null {
  return typeof loaded === "string" ? loaded : loaded?.url ?? null;
}

/** A music example as LilyPond engraved it for the editor (`engrave_score_snippet`): an SVG, or why there is none. */
export type ScoreEngraving =
  | { status: "engraved"; svg: string }
  | { status: "failed"; message: string; line: number | null; column: number | null }
  /** The project does not allow shell escape, so LilyPond was not run. */
  | { status: "untrusted" }
  | { status: "missing" };

/** What Visual mode reads from the editor's host when it draws, never while it is built. */
export type LatexVisualHost = {
  /** The project data the LaTeX editor reads: macros, the last build, citations, paths. */
  data: () => LatexEditorLiveData;
  /** A figure's image as a data or asset URL (the reference-image loader), or null when it cannot be read. A PDF page also comes with its width in points, which its labels are sized against. */
  loadImage: (path: string) => Promise<string | LoadedImage | null>;
  /** Follow a link Visual mode draws (an `\input`'s file). */
  open: (target: DefinitionTarget) => void;
  /** A project file's text, for the entry file of an editable figure an `\input` names. */
  readFile?: (path: string) => Promise<string>;
  /** Draw the selection toolbar over a Visual selection (the native app draws it; the classic app has its own). */
  selectionToolbar?: boolean;
  /** Open the drawing an editable figure's entry file was made from (docs/editable-figures.md). */
  openDrawing?: (entryPath: string) => void;
  /** Engrave a music example written in the paper: `source` is a whole LilyPond file (visual/score-source.ts). */
  engraveScore?: (source: string) => Promise<ScoreEngraving>;
};

/**
 * Whether Visual mode draws something over the pointer at `position` (a
 * hover's `side` says which side of it the pointer is). Visual mode provides
 * it; the source editor's own hovers ask it and stand aside, since the
 * pointer over a drawn chip lands on the command's source boundary, where
 * they would describe `\cite` itself instead of what the chip shows.
 */
export const visualDrawnAt = Facet.define<(state: EditorState, position: number, side: -1 | 1) => boolean>();

export function coveredByVisual(state: EditorState, position: number, side: -1 | 1): boolean {
  return state.facet(visualDrawnAt).some((drawn) => drawn(state, position, side));
}

/** The project data Visual mode draws from changed (macros, the last build's numbers, citations): draw again. */
export const latexVisualDataChanged = StateEffect.define<null>();

const compartment = new Compartment();

/**
 * The slot the source editor of a .tex file carries, empty until Visual fills
 * it, and the plugin that keeps it on the writer's choice: applied when the
 * view is built (a document that opens in Visual is drawn in the first
 * microtask, before paint) and again whenever the choice changes. Dispatches
 * wait for a microtask, as none may run inside an update.
 */
export function latexVisualSlot(host: LatexVisualHost): Extension {
  return [compartment.of([]), ViewPlugin.define((view) => {
    let destroyed = false;
    const wantsVisual = () => latexView() === "visual";
    // A view being built takes the choice as it stands, with no motion; a choice the writer changes crosses over.
    const apply = (changed: boolean) => queueMicrotask(() => {
      if (!destroyed) setLatexVisual(view, wantsVisual(), host, () => !destroyed && wantsVisual(), changed);
    });
    const unsubscribe = subscribeLatexView(() => apply(true));
    apply(false);
    return {
      destroy() {
        destroyed = true;
        unsubscribe();
      },
    };
  })];
}

// eslint-disable-next-line lingui/no-unlocalized-strings -- module specifier
type VisualModule = typeof import("./visual/latex-visual");
let loaded: VisualModule | null = null;
let loading: Promise<VisualModule> | null = null;
const loadVisual = () => (loading ??= import("./visual/latex-visual").then((module) => (loaded = module)));

/** Whether `state` draws in Visual mode. */
export function isLatexVisual(state: EditorState): boolean {
  const content = compartment.get(state);
  return Array.isArray(content) ? content.length > 0 : content != null;
}

/**
 * Where the caret's line sits in the pane, as the scroll that puts it back
 * there: every line changes height between Source and Visual, and the line
 * being written is the one that must not move. Null when the caret is off
 * screen, where the editor keeps its own place (the top line it shows).
 */
function caretLineHold(view: EditorView): StateEffect<unknown> | null {
  const { head } = view.state.selection.main;
  const caret = view.coordsAtPos(head);
  if (!caret) return null;
  const pane = view.scrollDOM.getBoundingClientRect();
  if (caret.bottom < pane.top || caret.top > pane.bottom) return null;
  return EditorView.scrollIntoView(head, { y: "start", yMargin: Math.max(0, caret.top - pane.top) });
}

/**
 * Fill or empty the slot of a view already on screen: the page crosses over
 * on the moderate tier (lib/view-transition.ts; every open .tex file follows
 * the one choice, and they share one transition), with the caret's line held
 * where it was. `content` is asked when the transition runs, a frame later, and answers
 * null when the view closed or the choice changed meanwhile.
 */
function reconfigure(view: EditorView, content: () => Extension | null, animate: boolean): void {
  // A view being built or not on screen (a document that opens in Visual, a hibernated one) has nothing to cross over from.
  if (!animate || !view.dom.isConnected || !view.scrollDOM.clientHeight) {
    const next = content();
    if (next) view.dispatch({ effects: compartment.reconfigure(next) });
    return;
  }
  void viewTransition(() => {
    const next = content();
    if (!next) return;
    const hold = caretLineHold(view);
    view.dispatch({ effects: hold ? [compartment.reconfigure(next), hold] : compartment.reconfigure(next) });
  });
}

/**
 * Put `view` in Visual mode or back in Source. The first switch to Visual
 * waits for its module; a switch made meanwhile (back to Source, or the view
 * closing) wins, as `current` decides at arrival.
 */
function setLatexVisual(view: EditorView, visual: boolean, host: LatexVisualHost, current: () => boolean, animate: boolean): void {
  if (!visual) {
    // `current` is also false once the view is destroyed, so the choice itself is what empties the slot.
    if (isLatexVisual(view.state)) reconfigure(view, () => (latexView() !== "visual" && isLatexVisual(view.state) ? [] : null), animate);
    return;
  }
  if (isLatexVisual(view.state)) return;
  const apply = (module: VisualModule) => {
    if (!current() || isLatexVisual(view.state)) return;
    reconfigure(view, () => (current() && !isLatexVisual(view.state) ? module.latexVisual(host) : null), animate);
  };
  if (loaded) apply(loaded);
  else void loadVisual().then(apply, () => {});
}
