/**
 * Writing mode: a .tex file as a page to write on and nothing else. It is
 * focus mode (the documents alone in the window) with the file in Visual, set
 * in a writer's monospace on a narrow measure, the sentence being written in
 * full ink and the rest quiet, and the line being written held in the middle
 * of the window (visual/visual-writing.ts draws that part).
 *
 * One switch turns all of it on, and off again as it was: the Source or
 * Visual choice made before comes back. Focus mode ending by any road
 * (Escape, its own key, a panel asked for) ends writing mode with it, so
 * plain focus mode stays what it was.
 *
 * The state is this window's and lasts until the window closes. It also
 * marks the document root (`data-writing`), which is what the stylesheets
 * read, so the shell that draws focus mode imports nothing for it.
 */
import { viewTransition } from "../../lib/view-transition";
import type { TrellisController } from "../../trellis/trellis-controller";
import { chooseLatexView, latexView } from "./latex-view-choice";

let on = false;
/** Puts back what entering changed. */
let restore: (() => void) | null = null;
const listeners = new Set<() => void>();

/** Whether this window is in writing mode. */
export const writingMode = (): boolean => on;

/** Calls `listener` whenever writing mode turns on or off; returns the unsubscribe. */
export function subscribeWritingMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Enter or leave writing mode. Everything it changes at once (the layout,
 * Visual for Source, the face, the quiet ink, the status bar) crosses over
 * as one view transition, so the switch lands a frame after it is thrown;
 * focus mode ending is already inside one, and takes writing mode with it
 * there and then.
 */
export function setWritingMode(controller: TrellisController, next: boolean): void {
  void viewTransition(() => applyWritingMode(controller, next), "layout");
}

function applyWritingMode(controller: TrellisController, next: boolean): void {
  if (next === on) return;
  on = next;
  if (next) {
    const view = latexView();
    document.documentElement.dataset.writing = "on";
    chooseLatexView("visual");
    // Focus mode is entered through a handler that may answer later: it has
    // ended only once it was seen to begin.
    let entered = controller.ui.get().focus;
    const unsubscribe = controller.ui.subscribe(() => {
      const { focus } = controller.ui.get();
      if (focus) entered = true;
      else if (entered) applyWritingMode(controller, false);
    });
    restore = () => {
      unsubscribe();
      chooseLatexView(view);
    };
    controller.setFocus(true);
  } else {
    delete document.documentElement.dataset.writing;
    restore?.();
    restore = null;
    if (controller.ui.get().focus) controller.setFocus(false);
  }
  listeners.forEach((listener) => listener());
}
