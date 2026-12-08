import { chooseProjectMenuItem, findSettingsDialog, projectCommands } from "./app-test-utils";
import { appHarness } from "./app-test-mount";
import { settingsDialog } from "./app-test-settings";
import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

// A build with `LATTICE_SELF_UPDATE` false (vite.config.ts): this fork's.
vi.mock("../telemetry/updates-itself", () => ({ updatesItself: () => false }));

const { renderApp } = appHarness({ settingsDialog });

// The only releases are upstream's, and installing one would replace the fork.
it("a Mac copy built from source says so, and offers neither a check nor upstream's releases", async () => {
  renderApp(projectCommands());
  await chooseProjectMenuItem("Settings");
  await findSettingsDialog();
  fireEvent.click(screen.getByRole("button", { name: "Editor & builds" }));
  expect(screen.getByText("This copy of Lattice is built from source and doesn’t update itself.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Check for updates" })).not.toBeInTheDocument();
  expect(screen.queryByText("Automatic updates")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "GitHub Releases" })).not.toBeInTheDocument();
});
