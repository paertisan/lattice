/**
 * A layout switch the writer asks for (focus mode, a layout preset, another
 * workspace) dissolves from the old arrangement to the new one. The motion
 * (lib/view-transition.ts) loads with the workspace, which installs it here;
 * the titlebar, the command table and focus mode's bar, all in the startup
 * bundle, reach it through this one call and carry none of it.
 *
 * Only a command's own entry point goes through `switchLayout`: the switch
 * then runs a frame later, so a step that another step follows in the same
 * call (a panel shown out of focus mode, a workspace deleted) calls the
 * controller directly and stays immediate.
 */
type Run = (update: () => void) => void;

let transition: Run | null = null;

/** Install how a switch is animated; returns the uninstall. */
export function installLayoutTransition(run: Run): () => void {
  transition = run;
  return () => {
    if (transition === run) transition = null;
  };
}

/** Run `update`, a layout switch, as a transition where one is installed. */
export function switchLayout(update: () => void): void {
  if (transition) transition(update);
  else update();
}
