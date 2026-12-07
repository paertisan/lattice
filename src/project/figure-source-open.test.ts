import { beforeEach, describe, expect, it, vi } from "vitest";
import { figureEntryBeside, isDrawingFile, openDrawingOf, openFigureSource, openScoresWith } from "./figure-source-open";

const { invoke, notifyError, confirmAction } = vi.hoisted(() => ({ invoke: vi.fn(), notifyError: vi.fn(), confirmAction: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../app-utils", () => ({ toMessage: (reason: unknown) => String(reason), confirmAction }));
vi.mock("../telemetry/app-notify", () => ({ notifyError }));

const opened = () => invoke.mock.calls.filter(([command]) => command === "open_figure_source").map(([, args]) => args);

describe("opening a figure's source", () => {
  beforeEach(() => { invoke.mockReset(); notifyError.mockReset(); confirmAction.mockReset(); });

  it("leaves what happens to the host, and says when it fails", async () => {
    invoke.mockResolvedValueOnce(true);
    await openFigureSource("figures/a.reactio");
    expect(opened()).toEqual([{ path: "figures/a.reactio" }]);
    expect(confirmAction).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
    invoke.mockRejectedValueOnce(new Error("a.reactio could not be found."));
    await openFigureSource("a.reactio");
    expect(notifyError).toHaveBeenCalledTimes(1);
  });

  it("opens an SVG only when the user agrees, every time", async () => {
    invoke.mockImplementation(async (_command: string, args: { agreed?: boolean }) => Boolean(args.agreed));
    confirmAction.mockResolvedValueOnce(false);
    await openFigureSource("figures/a.svg");
    expect(opened()).toEqual([{ path: "figures/a.svg" }]);
    confirmAction.mockResolvedValueOnce(true);
    await openFigureSource("figures/a.svg");
    expect(opened().slice(1)).toEqual([{ path: "figures/a.svg" }, { path: "figures/a.svg", agreed: true }]);
    expect(confirmAction).toHaveBeenCalledTimes(2);
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("opens the drawing an entry names, skipping files that are not figures", async () => {
    invoke.mockImplementation(async (command: string, args: { path: string }) => {
      if (command === "open_figure_source") return true;
      if (args.path === "figures/a.tex") return "% editable-figure source: a.reactio\n";
      if (args.path === "plain.tex") return "\\section{x}";
      throw new Error("missing");
    });
    await expect(openDrawingOf("missing.tex", "plain.tex", "figures/a.tex")).resolves.toBe(true);
    expect(opened()).toEqual([{ path: "figures/a.reactio" }]);
    await expect(openDrawingOf("plain.tex")).resolves.toBe(false);
  });

  it("opens a music example's score here, and leaves it to the host with nothing to open it", async () => {
    const open = vi.fn();
    const stop = openScoresWith(open);
    await openFigureSource("figures/opening.ly");
    expect(open).toHaveBeenCalledWith("figures/opening.ly");
    expect(opened()).toEqual([]);
    // A drawing still goes to its program.
    invoke.mockResolvedValue(true);
    await openFigureSource("figures/a.drawio");
    expect(opened()).toEqual([{ path: "figures/a.drawio" }]);
    stop();
    await openFigureSource("figures/opening.ly");
    expect(open).toHaveBeenCalledTimes(1);
    expect(opened()).toEqual([{ path: "figures/a.drawio" }, { path: "figures/opening.ly" }]);
    // The score beside an example's files is its drawing, and a tree click opens it as text.
    const paths = ["figures/opening.tex", "figures/opening.pdf", "figures/opening.ly"];
    expect(figureEntryBeside("figures/opening.pdf", paths)).toBe("figures/opening.tex");
    expect(isDrawingFile("figures/opening.ly")).toBe(false);
  });

  it("knows drawings for the tree, leaving SVG to Lattice's preview", () => {
    expect(isDrawingFile("f/a.REACTIO")).toBe(true);
    expect(isDrawingFile("f/a.drawio")).toBe(true);
    expect(isDrawingFile("f/a.svg")).toBe(false);
    expect(isDrawingFile("f/a.tex")).toBe(false);
  });

  it("finds a figure's entry from its .tex or .pdf when a drawing lies beside it", () => {
    const paths = ["f/Document_1.tex", "f/Document_1.pdf", "f/Document 1.reactio", "f/x.tex", "main.tex", "f/sub/x.reactio"];
    expect(figureEntryBeside("f/Document_1.pdf", paths)).toBe("f/Document_1.tex");
    expect(figureEntryBeside("f/Document_1.tex", paths)).toBe("f/Document_1.tex");
    expect(figureEntryBeside("f/x.tex", paths)).toBeNull();
    expect(figureEntryBeside("main.tex", paths)).toBeNull();
    expect(figureEntryBeside("f/Document 1.reactio", paths)).toBeNull();
  });
});
