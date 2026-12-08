import { chooseProjectMenuItem, findEditorView, findSettingsDialog, projectCommands } from "./app-test-utils";
import { appHarness } from "./app-test-mount";
import { documentCanvas } from "./app-test-canvas";
import { settingsDialog } from "./app-test-settings";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

// Every line of fork-features.ts flipped off, the Agent and Literature
// discovery it keeps included: each must already be wired at every entry point.
vi.mock("../platform/fork-features", async (original) => ({
  ...(await original<typeof import("../platform/fork-features")>()),
  featureOn: () => false,
}));

const { renderApp } = appHarness({ documentCanvas, settingsDialog });

const mousePress = { button: 0, ctrlKey: false, pointerType: "mouse" };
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

it("hides the Agent, Overleaf, the Terminal and Literature discovery once their lines are flipped", async () => {
  renderApp(projectCommands());
  await findEditorView(".source-editor[data-editor-pane='primary'] .cm-editor");

  // The default layout has no Agent tab beside Project.
  expect(screen.getByRole("tab", { name: "Project" })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Agent" })).not.toBeInTheDocument();

  // The Panels menu: no toggle and no tool. Git, which the agent's runtime serves, stays.
  fireEvent.pointerDown(screen.getByRole("button", { name: "Panels" }), mousePress);
  await screen.findByRole("menuitemcheckbox", { name: /Project/ });
  const panels = screen.getAllByRole("menuitemcheckbox").map((item) => item.textContent ?? "").join("\n");
  expect(panels).not.toMatch(/Agent|Terminal/);
  const tools = screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
  expect(tools).toContain("Source control");
  expect(tools).not.toContain("Overleaf");
  expect(tools).not.toContain("Literature");
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

  // The palette.
  const panelCommands = await paletteRows("panel", /Show Source control panel/);
  expect(panelCommands).not.toMatch(/Agent|Terminal|Overleaf|Literature/);
  expect(await paletteRows("overleaf", /Export project ZIP/)).not.toMatch(/Overleaf project|Overleaf ZIP|Sync with Overleaf/);
  expect(await paletteRows("literature", /Search the project for “literature”/)).not.toMatch(/Discover literature|Literature services/);

  // The project title's menu.
  fireEvent.pointerDown(await screen.findByRole("button", { name: "Switch project" }), { button: 0 });
  await screen.findByRole("menuitem", { name: "Export ZIP" });
  expect(screen.queryByRole("menuitem", { name: "Open from Overleaf" })).not.toBeInTheDocument();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

  // Settings: the Agent's seven pages and the two integrations are gone, with their groups.
  await chooseProjectMenuItem("Settings");
  const settings = within(await findSettingsDialog());
  for (const page of ["Providers", "MCP", "Skills", "Usage & limits", "Archived threads", "Model endpoint", "Environment", "Overleaf", "Literature services", "Plugins"]) {
    expect(settings.queryByRole("button", { name: page })).not.toBeInTheDocument();
  }
  expect(settings.queryByText("Integrations")).not.toBeInTheDocument();
  expect(settings.getByRole("button", { name: "TeX doctor" })).toBeInTheDocument();
});
