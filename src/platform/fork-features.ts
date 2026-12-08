/**
 * This fork's feature switches: what an academic music writer never uses is
 * taken off the menus, the palette, the panels, Settings and the new-project
 * dialog. Only entry points go. The code behind them stays as upstream ships
 * it, so a merge from upstream touches nothing here, and a project that
 * already holds a spreadsheet, a board or a deck still opens it.
 *
 * One line per feature: `false` hides it, `true` shows it again. What each
 * line hides is listed in fork-entry-points.ts, beside the few lists that
 * read their own switch where they are built.
 *
 * The table is read only in this fork's builds (`LATTICE_FORK_FEATURES`,
 * vite.config.ts). The suite leaves the flag unset, so every feature is on
 * and upstream's tests run as shipped; the fork's own test mocks `featureOn`
 * with the table (src/app/app-fork-features.test.tsx).
 */
export const FORK_FEATURES = {
  /** Every built-in template but Blank article and the Chicago music article. */
  venueTemplates: false,
  /** New spreadsheet, New board and New presentation. */
  canvasCreation: false,
  /** Export for arXiv. */
  arxivExport: false,
  /** Plugins: the Settings page and the palette's plugin commands. */
  plugins: false,
  /** Overleaf: opening, importing its ZIP, sync, its panel and its Settings page. A linked project is a plain folder. */
  overleaf: false,
  /** The Terminal panel, its key and its commands. */
  terminal: false,
  // Kept. Each is wired all the same: its line hides it everywhere.
  /** The AI Agent: its panel, its commands and its seven Settings pages. The runtime still serves the Git panel. */
  agent: true,
  /** Literature discovery and the Literature services Settings page. Not decided yet. */
  literature: true,
} as const satisfies Record<string, boolean>;

export type ForkFeature = keyof typeof FORK_FEATURES;

/** Whether `feature` is offered: always, except what this fork's builds switch off. */
export function featureOn(feature: ForkFeature): boolean {
  return import.meta.env.LATTICE_FORK_FEATURES !== true || FORK_FEATURES[feature];
}
