/**
 * What each of this fork's feature switches (fork-features.ts) takes away,
 * where a feature is reached by name: a command of the command table, a
 * panel of the workspace, a page of Settings. The lists that build those
 * (use-command-table.ts, the Panels menu, the Settings nav and its search
 * index) each ask here, so a switched-off feature has one answer everywhere:
 * the palette, the keys and the macOS menu all run commands by id, a saved
 * layout names its panels by kind, and a search result opens a page by tab.
 *
 * Eager, as the command table and the title bar are: names only, no imports
 * but the table.
 */
import { featureOn, type ForkFeature } from "./fork-features";

/* eslint-disable lingui/no-unlocalized-strings -- command ids, panel kinds and Settings tabs */
const COMMANDS: Partial<Record<ForkFeature, string>> = {
  arxivExport: "export-arxiv",
  // Proofread, Polish and Rewrite hand the selection to the agent, as Revise does the annotations.
  agent: "proofread polish rewrite annotations-revise",
  overleaf: "import-zip overleaf-open overleaf-sync overleaf-web margin-review-auto margin-review-markers margin-review-off margin-review-here",
  literature: "discover",
};

/** The features that are a panel of the workspace, each under its own name as a layout's view type. */
const PANELS: readonly string[] = ["agent", "overleaf", "terminal", "literature"] satisfies ForkFeature[];

const SETTINGS_TABS: Partial<Record<ForkFeature, string>> = {
  plugins: "plugins",
  agent: "agent mcp api usage archived model-endpoint environment",
  overleaf: "overleaf",
  literature: "literature",
};
/* eslint-enable lingui/no-unlocalized-strings */

/** Whether `name` is offered: on no list, or on the list of a feature that is on. */
const offered = (lists: Partial<Record<ForkFeature, string>>, name: string) =>
  (Object.keys(lists) as ForkFeature[]).every((feature) => featureOn(feature) || !lists[feature]!.split(" ").includes(name));

/** Whether the workspace has a panel of view type `kind`: shown, toggled, opened or restored from a saved layout. */
export const panelOn = (kind: string) => !PANELS.includes(kind) || featureOn(kind as ForkFeature);

/** Whether the command table lists and runs command `id`; a panel's Show or Hide (`panel-<kind>`) goes with its panel. */
export const commandOn = (id: string) => offered(COMMANDS, id) && (!id.startsWith("panel-") || panelOn(id.slice(6)));

/** Whether Settings has page `tab`, in its nav and its search. */
export const settingsTabOn = (tab: string) => offered(SETTINGS_TABS, tab);
