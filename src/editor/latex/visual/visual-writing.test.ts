import { describe, expect, it, vi } from "vitest";
import type { TrellisController } from "../../../trellis/trellis-controller";
import { latexView } from "../latex-view-choice";
import { setWritingMode, writingMode } from "../latex-writing-mode";
import { host, text, visualView } from "./visual-test-editor";
import { reflowIn } from "./visual-writing";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => "") }));
vi.hoisted(() => {
  Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
});

/** A layout controller as far as writing mode asks: focus mode, and who listens for it. */
function controller() {
  let focus = false;
  const listeners = new Set<() => void>();
  const set = (next: boolean) => {
    focus = next;
    listeners.forEach((listener) => listener());
  };
  return {
    setFocus: set,
    ui: { get: () => ({ focus }), subscribe: (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener)) },
  } as unknown as TrellisController;
}

const PREAMBLE = "\\documentclass{article}\n\\usepackage[notes,backend=biber]{biblatex-chicago}\n\\DeclareFloatingEnvironment[name=Example]{example}\n\\begin{document}\n";
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("writing mode", () => {
  it("is focus mode in Visual, and leaves as it came", () => {
    const trellis = controller();
    localStorage.setItem("lattice.latex-view.v1", "source");
    setWritingMode(trellis, true);
    expect(writingMode()).toBe(true);
    expect(trellis.ui.get().focus).toBe(true);
    expect(latexView()).toBe("visual");
    expect(document.documentElement.dataset.writing).toBe("on");
    // Focus mode ending by its own road ends writing mode with it.
    trellis.setFocus(false);
    expect(writingMode()).toBe(false);
    expect(latexView()).toBe("source");
    expect(document.documentElement.dataset.writing).toBeUndefined();
    setWritingMode(trellis, true);
    setWritingMode(trellis, false);
    expect(trellis.ui.get().focus).toBe(false);
  });

  it("folds a footnote of several lines into its number, and opens it under the caret", async () => {
    const trellis = controller();
    const doc = `${PREAMBLE}Before.\\footnote{A note that\nruns over \\emph{two} lines.} After it.\n\nElsewhere.\n\\end{document}\n`;
    const view = await visualView(doc, doc.indexOf("Elsewhere") + 2);
    setWritingMode(trellis, true);
    await settle();
    expect(text(view)).toContain("Before.1 After it.");
    expect(text(view)).not.toContain("runs over");
    view.dispatch({ selection: { anchor: doc.indexOf("runs over") + 2 } });
    // Under the caret it reads as any styled text does: its words, in their braces.
    expect(text(view)).toContain("Before.{A note that");
    expect(text(view)).toContain("lines.} After it.");
    setWritingMode(trellis, false);
    await settle();
  });

  it("draws \\enquote as its quotation marks, the inner pair inside another", async () => {
    const doc = `${PREAMBLE}He called it \\enquote{a rondo of \\enquote{everything}} and \\enquote*{more}.\n\nElsewhere.\n\\end{document}\n`;
    const view = await visualView(doc, doc.indexOf("Elsewhere") + 2);
    expect(text(view)).toContain("He called it “a rondo of ‘everything’” and ‘more’.");
    view.dispatch({ selection: { anchor: doc.indexOf("more") + 1 } });
    expect(text(view)).toContain("“a rondo of ‘everything’” and {more}.");
  });

  it("keeps the sentence being written in ink, numbers the notes and counts the words", async () => {
    const trellis = controller();
    const body = "One starts.\\footnote{An aside.} Two cites.\\autocite[311]{kerman1980} Three both.\\autocites{cone1960}{meyer1956}\n\\end{document}\n";
    const doc = PREAMBLE + body;
    const view = await visualView(doc, doc.indexOf("kerman1980") + 2);
    expect(view.dom.classList.contains("lx-writing")).toBe(false);
    expect(view.contentDOM.querySelector(".lx-tex-footnote-mark")?.textContent).toBe("†");
    expect(text(view)).toContain("An aside.");
    setWritingMode(trellis, true);
    await settle();
    expect(view.dom.classList.contains("lx-writing")).toBe(true);
    expect(view.contentDOM.querySelector(".lx-write-now")?.textContent).toContain("Two cites.");
    expect(view.contentDOM.querySelector(".lx-tex-footnote-mark")?.textContent).toBe("1");
    // A footnote's words are off the page until the caret enters it.
    expect(text(view)).not.toContain("An aside.");
    expect([...view.contentDOM.querySelectorAll(".lx-tex-note-mark")].map((mark) => mark.textContent)).toEqual(["3"]);
    // The caret's own note shows its source; away from it, it is a number like the rest.
    expect(text(view)).toContain("\\autocite[311]{kerman1980}");
    view.dispatch({ selection: { anchor: doc.indexOf("One") + 1 } });
    expect([...view.contentDOM.querySelectorAll(".lx-tex-note-mark")].map((mark) => mark.textContent)).toEqual(["2", "3"]);
    expect(text(view)).not.toContain("\\autocite");
    expect(view.contentDOM.querySelector<HTMLElement>(".lx-tex-note-mark .lx-tex-chip-key")?.dataset.key).toBe("kerman1980");
    expect(view.contentDOM.querySelector(".lx-write-now")?.textContent).toContain("One starts.");
    // The sentence's ink reaches the note drawn at its end.
    expect(view.contentDOM.querySelector(".lx-write-now .lx-tex-footnote-mark")?.textContent).toBe("1");
    expect(view.dom.querySelector(".lx-writing-status")?.textContent).toBe("8 words");
    setWritingMode(trellis, false);
    await settle();
    expect(view.dom.classList.contains("lx-writing")).toBe(false);
    expect(view.contentDOM.querySelector(".lx-write-now")).toBeNull();
    expect(view.dom.querySelector(".lx-writing-status")).toBeNull();
    expect(view.contentDOM.querySelector(".lx-tex-note-mark")).toBeNull();
  });

  it("eases the ink across when the caret moves to another sentence, and never under typing", async () => {
    const trellis = controller();
    const doc = `${PREAMBLE}One starts. Two follows. Three ends.\n\\end{document}\n`;
    const view = await visualView(doc, doc.indexOf("One") + 1);
    setWritingMode(trellis, true);
    await settle();
    const marked = (selector: string) => [...view.contentDOM.querySelectorAll(selector)].map((mark) => mark.textContent?.trim());
    // The sentence the mode opens on rests in ink: nothing eased it there.
    expect(marked(".lx-write-now")).toEqual(["One starts."]);
    expect(marked(".lx-write-in, .lx-write-was")).toEqual([]);
    view.dispatch({ selection: { anchor: doc.indexOf("Two") + 1 } });
    expect(marked(".lx-write-in")).toEqual(["Two follows."]);
    expect(marked(".lx-write-was")).toEqual(["One starts."]);
    // A caret moving inside the sentence leaves its marks alone, so the ease is not started again.
    const arriving = view.contentDOM.querySelector(".lx-write-in");
    view.dispatch({ selection: { anchor: doc.indexOf("Two") + 3 } });
    expect(view.contentDOM.querySelector(".lx-write-in")).toBe(arriving);
    // Typing is always in full ink: the marks settle at once.
    view.dispatch({ changes: { from: doc.indexOf("Two") + 3, insert: "x" }, selection: { anchor: doc.indexOf("Two") + 4 } });
    expect(marked(".lx-write-in, .lx-write-was")).toEqual([]);
    expect(marked(".lx-write-now")).toEqual(["Twox follows."]);
    // Left alone, an ease ends by itself once it has run.
    view.dispatch({ selection: { anchor: doc.indexOf("Three") + 1 } });
    expect(marked(".lx-write-in")).toEqual(["Three ends."]);
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(marked(".lx-write-in, .lx-write-was")).toEqual([]);
    expect(marked(".lx-write-now")).toEqual(["Three ends."]);
    setWritingMode(trellis, false);
  });

  it("tells the page moving under the line being written from the caret moving", () => {
    const line = { from: 400, within: 14 };
    // Typed on the same line while a block above it lost 70 px: all of the aim's move is the page's, put back at once.
    expect(reflowIn(-70, line, line)).toBe(-70);
    // The paragraph wrapped onto a new line: the caret's own move, which glides.
    expect(reflowIn(31.5, line, { from: 400, within: 45.5 })).toBe(0);
    // Both in one keystroke: the wrap glides, the 70 px do not.
    expect(reflowIn(-38.5, line, { from: 400, within: 45.5 })).toBe(-70);
    // Another line of the source (Return, an arrow key, a click): the caret's move, whatever else happened.
    expect(reflowIn(-70, line, { from: 520, within: 14 })).toBe(0);
    // Nothing to compare with: the pane was let go, or the caret is beside a block.
    expect(reflowIn(-70, null, line)).toBe(0);
    expect(reflowIn(-70, line, null)).toBe(0);
  });

  it("leaves citations as they print where the style puts them in the text", async () => {
    const trellis = controller();
    const doc = "\\documentclass{article}\n\\usepackage[authordate]{biblatex-chicago}\n\\begin{document}\nOne cites.\\autocite{kerman1980} Two.\n\\end{document}\n";
    const view = await visualView(doc, doc.indexOf("Two"), host({ citations: [] }));
    setWritingMode(trellis, true);
    await settle();
    expect(view.contentDOM.querySelector(".lx-tex-note-mark")).toBeNull();
    expect(view.contentDOM.querySelector(".lx-tex-cite")?.textContent).toBe("[kerman1980]");
    setWritingMode(trellis, false);
  });

  it("draws a float the preamble declares as a float, numbered by its own name", async () => {
    const doc = `${PREAMBLE}Text.\n\\begin{example}\n\\centering\n\\includegraphics{a.png}\n\\caption{The opening figure}\n\\end{example}\nMore.\n\\end{document}\n`;
    const view = await visualView(doc, doc.indexOf("Text"));
    expect(view.contentDOM.querySelector(".lx-tex-float-block")).not.toBeNull();
    expect(view.contentDOM.querySelector(".lx-tex-float-caption")?.textContent).toBe("Example ?: The opening figure");
    // Without the declaration, `example` is the theorem-like block it is elsewhere.
    const plain = await visualView("\\begin{document}\nText.\n\\begin{example}\nAn example.\n\\end{example}\n\\end{document}\n", 20);
    expect(plain.contentDOM.querySelector(".lx-tex-float-block")).toBeNull();
    expect(plain.contentDOM.querySelector(".lx-tex-env-example")?.textContent).toBe("Example");
  });
});
