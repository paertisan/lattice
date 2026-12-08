import { chooseProjectMenuItem, findEditorView, findSettingsDialog, projectCommands } from "./app-test-utils";
import { appHarness } from "./app-test-mount";
import { documentCanvas } from "./app-test-canvas";
import { settingsDialog } from "./app-test-settings";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

// A build with `LATTICE_FORK_FEATURES` (vite.config.ts): this fork's, with the
// table as fork-features.ts has it.
vi.mock("../platform/fork-features", async (original) => {
  const actual = await original<typeof import("../platform/fork-features")>();
  return { ...actual, featureOn: (feature: keyof typeof actual.FORK_FEATURES) => actual.FORK_FEATURES[feature] };
});

const { renderApp } = appHarness({ documentCanvas, settingsDialog });

const mousePress = { button: 0, ctrlKey: false, pointerType: "mouse" };
const menuItems = () => screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
const closeMenu = async () => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
};
/** The palette's rows for `query`, once the row `present` has shown the search has run. */
const paletteRows = async (query: string, present: RegExp) => {
  fireEvent.keyDown(window, { key: "p", metaKey: true, shiftKey: true });
  const input = await screen.findByRole("searchbox", { name: "Command palette" });
  fireEvent.change(input, { target: { value: query } });
  await screen.findByRole("option", { name: present });
  const rows = screen.getAllByRole("option").map((row) => row.textContent ?? "");
  fireEvent.keyDown(input, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("searchbox", { name: "Command palette" })).not.toBeInTheDocument());
  return rows.join("\n");
};

it("offers a music writer no spreadsheet, board, deck, arXiv export, plugin, conference template, Overleaf or Terminal", async () => {
  renderApp(projectCommands());
  await findEditorView(".source-editor[data-editor-pane='primary'] .cm-editor");

  // The Project panel's + menu.
  fireEvent.pointerDown(screen.getByRole("button", { name: "New…" }), mousePress);
  await screen.findByRole("menuitem", { name: "New LaTeX file" });
  expect(menuItems()).toEqual(["New LaTeX file", "New Markdown file", "New folder", "Import files…"]);
  await closeMenu();

  // The palette: what is left of each family, and none of what is hidden.
  const creations = await paletteRows("new", /New LaTeX file/);
  expect(creations).not.toMatch(/spreadsheet|board|presentation/i);
  const exports = await paletteRows("export", /Export project ZIP/);
  expect(exports).not.toMatch(/arXiv/);
  const plugins = await paletteRows("plugin", /Search the project for “plugin”/);
  expect(plugins).not.toMatch(/Plugins/);

  // The project title's menu.
  fireEvent.pointerDown(await screen.findByRole("button", { name: "Switch project" }), { button: 0 });
  await screen.findByRole("menuitem", { name: "Export ZIP" });
  expect(menuItems()).not.toContain("Export for arXiv…");
  expect(menuItems()).not.toContain("Open from Overleaf");
  await closeMenu();

  // The Panels menu: no Terminal toggle and no Overleaf tool; the Agent and Literature stay.
  fireEvent.pointerDown(screen.getByRole("button", { name: "Panels" }), mousePress);
  await screen.findByRole("menuitemcheckbox", { name: /Project/ });
  const toggles = screen.getAllByRole("menuitemcheckbox").map((item) => item.textContent ?? "").join("\n");
  expect(toggles).toMatch(/Agent/);
  expect(toggles).not.toMatch(/Terminal/);
  expect(menuItems()).toContain("Literature");
  expect(menuItems()).not.toContain("Overleaf");
  await closeMenu();
  const panelCommands = await paletteRows("panel", /Show Source control panel/);
  expect(panelCommands).toMatch(/Agent panel/);
  expect(panelCommands).not.toMatch(/Terminal|Overleaf/);
  expect(await paletteRows("overleaf", /Export project ZIP/)).not.toMatch(/Overleaf project|Overleaf ZIP|Sync with Overleaf/);

  // The new-project dialog: Blank article and the music article, nothing else.
  await chooseProjectMenuItem("New project");
  const trigger = await screen.findByLabelText("Venue template");
  expect(trigger).toHaveTextContent("Music article, Chicago style (biblatex-chicago)");
  fireEvent.pointerDown(trigger, mousePress);
  await screen.findByRole("option", { name: "Blank article" });
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Blank article", "Music article, Chicago style (biblatex-chicago)",
  ]);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

  // Settings: no Plugins or Overleaf page, in the nav or the search; the Agent and Literature stay.
  await chooseProjectMenuItem("Settings");
  const settings = within(await findSettingsDialog());
  expect(settings.queryByRole("button", { name: "Plugins" })).not.toBeInTheDocument();
  expect(settings.queryByRole("button", { name: "Overleaf" })).not.toBeInTheDocument();
  for (const page of ["Providers", "Environment", "Literature services"]) {
    expect(settings.getByRole("button", { name: page })).toBeInTheDocument();
  }
  fireEvent.change(settings.getByRole("searchbox"), { target: { value: "plugin" } });
  await waitFor(() => expect(settings.queryByRole("button", { name: "Providers" })).not.toBeInTheDocument());
  expect(settings.queryByText("Install from URL…")).not.toBeInTheDocument();
});
