/**
 * A change of the whole picture (a document's other view, another layout, a
 * panel closing) as a same-document View Transition: the browser holds a
 * picture of the page as it was and dissolves it into the page as it is,
 * so what did not change stands still and only what did crosses over. The
 * styles are in styles/view-transitions.css, one tier per `kind`.
 *
 * `startViewTransition` runs its update a frame later, after the old picture
 * is taken, so only a change nothing waits on synchronously goes through
 * here: a writer's own command, never a step another step follows. Without
 * the API (WebKit before Safari 18), with motion reduced or in a hidden
 * window the update runs at once, as it did before.
 *
 * Imported only by chunks that load after startup (the workspace, the source
 * editor's Visual switch, writing mode), so startup carries none of it.
 */
import { prefersReducedMotion } from "./reduced-motion";

/**
 * What changes, which picks the tier: a `view` is one panel's content
 * (moderate), a `layout` the arrangement of the window (slow), and `leave`
 * something going away (the slow tier's exit).
 */
export type ViewTransitionKind = "view" | "layout" | "leave";
type Update = () => void | Promise<void>;

/** The larger change names a transition several updates share. */
const RANK: Record<ViewTransitionKind, number> = { view: 0, leave: 1, layout: 2 };

/** Updates asked for before the browser has taken its picture: they all run in that one transition. */
let waiting: { updates: Update[]; kind: ViewTransitionKind; done: Promise<void> } | null = null;
/** An update is running (and the microtasks it queued): what it changes is part of the transition under way. */
let updating = false;
let latest: ViewTransition | null = null;

/** Whether the code now running is the update of a transition that is drawn, so its own motion can stand aside. */
export const inViewTransition = (): boolean => updating;

/** The updates of one transition, run inside its callback. */
function runAll(updates: readonly Update[]): Promise<void> {
  updating = true;
  try {
    // Every update runs, in order, before any is waited for: the page must be in its new state when this returns.
    const results = updates.map((update) => update());
    return Promise.all(results).then(() => undefined);
  } finally {
    // After the microtasks the updates queued (an editor's reconfigure, React's own flush).
    queueMicrotask(() => {
      updating = false;
    });
  }
}

/** `update` with no transition: at once, as it ran before there were any. */
const runNow = (update: Update): Promise<void> => Promise.resolve(update());

/**
 * Run `update` as a view transition of `kind`; resolves once it has run.
 * `update` may return a promise when the change lands a moment later (a
 * close a guard lets through): the new picture waits for it.
 */
export function viewTransition(update: Update, kind: ViewTransitionKind = "view"): Promise<void> {
  // A change made while another is being applied is part of it.
  if (updating) return runNow(update);
  if (waiting) {
    waiting.updates.push(update);
    if (RANK[kind] > RANK[waiting.kind]) {
      waiting.kind = kind;
      document.documentElement.dataset.viewTransition = kind;
    }
    return waiting.done;
  }
  if (typeof document.startViewTransition !== "function" || prefersReducedMotion() || document.visibilityState !== "visible") {
    return runNow(update);
  }
  const root = document.documentElement;
  const batch = { updates: [update], kind, done: Promise.resolve() };
  let transition: ViewTransition;
  try {
    root.dataset.viewTransition = kind;
    transition = document.startViewTransition(() => {
      if (waiting === batch) waiting = null;
      return runAll(batch.updates);
    });
  } catch {
    // A document that cannot transition (not fully active) still gets its change.
    delete root.dataset.viewTransition;
    return runNow(update);
  }
  waiting = batch;
  latest = transition;
  batch.done = transition.updateCallbackDone;
  // A newer transition skips this one, which rejects `ready`; the update's own failure is `done`'s to report.
  transition.ready.catch(() => {});
  const finish = () => {
    if (latest !== transition) return;
    latest = null;
    delete root.dataset.viewTransition;
  };
  transition.finished.then(finish, finish);
  return batch.done;
}
