import { expect, it, vi } from "vitest";
import { FORK_FEATURES } from "./fork-features";
import { commandOn, panelOn, settingsTabOn } from "./fork-entry-points";

// Each feature off in turn, as flipping its one line in fork-features.ts would.
const off = vi.hoisted(() => ({ features: new Set<string>() }));
vi.mock("./fork-features", async (original) => ({
  ...(await original<typeof import("./fork-features")>()),
  featureOn: (feature: string) => !off.features.has(feature),
}));

const without = (...features: (keyof typeof FORK_FEATURES)[]) => { off.features = new Set(features); };

it("offers everything while every feature is on, as the suite and upstream's builds have it", () => {
  without();
  for (const id of ["export-arxiv", "proofread", "overleaf-open", "discover", "panel-agent", "panel-terminal", "build"]) expect(commandOn(id)).toBe(true);
  for (const kind of ["agent", "terminal", "overleaf", "literature", "project", "git"]) expect(panelOn(kind)).toBe(true);
  for (const tab of ["plugins", "agent", "environment", "overleaf", "literature", "appearance"]) expect(settingsTabOn(tab)).toBe(true);
});

it("takes a switched-off feature's commands, panel and Settings pages, and nothing else", () => {
  without("arxivExport", "plugins");
  expect(commandOn("export-arxiv")).toBe(false);
  expect(commandOn("export-zip")).toBe(true);
  expect(settingsTabOn("plugins")).toBe(false);
  expect(settingsTabOn("overleaf")).toBe(true);

  without("agent");
  for (const id of ["panel-agent", "proofread", "polish", "rewrite", "annotations-revise"]) expect(commandOn(id)).toBe(false);
  for (const tab of ["agent", "mcp", "api", "usage", "archived", "model-endpoint", "environment"]) expect(settingsTabOn(tab)).toBe(false);
  expect(panelOn("agent")).toBe(false);
  // The Git panel is served by the agent's runtime, and stays.
  expect(panelOn("git")).toBe(true);
  expect(commandOn("panel-git")).toBe(true);

  without("overleaf");
  for (const id of ["panel-overleaf", "import-zip", "overleaf-open", "overleaf-sync", "overleaf-web", "margin-review-auto", "margin-review-here"]) expect(commandOn(id)).toBe(false);
  expect(panelOn("overleaf")).toBe(false);
  expect(settingsTabOn("overleaf")).toBe(false);

  without("terminal");
  expect(panelOn("terminal")).toBe(false);
  expect(commandOn("panel-terminal")).toBe(false);
  // ⌘W still closes a document tab.
  expect(commandOn("close-tab")).toBe(true);

  without("literature");
  expect(panelOn("literature")).toBe(false);
  expect(commandOn("discover")).toBe(false);
  expect(commandOn("panel-literature")).toBe(false);
  expect(settingsTabOn("literature")).toBe(false);
  // Adding a paper by DOI or title is not discovery.
  expect(commandOn("bib")).toBe(true);
});
