/**
 * Music examples written in the paper: the scan that finds them, the
 * engraving drawn in their place, and the sheet their code opens in.
 */
import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { describe, expect, it, vi } from "vitest";
import type { ScoreEngraving } from "../latex-visual-switch";
import { scanConstructs } from "./visual-scan";
import { editScore } from "./visual-score";
import { scoreAt, scoreCode, scoreEditing } from "./visual-score-editor";
import { host, press, visualView } from "./visual-test-editor";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => "") }));

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="172.5" height="40" viewBox="0 0 172.5 40"></svg>';
const PAPER = String.raw`\documentclass{article}
\usepackage{lyluatex}
\begin{document}
Before.

\begin{lilypond}[staffsize=14]
  c'4 d' e' f'
\end{lilypond}

After \lilypond[notime]{g'4 a'} here.
\end{document}`;

/** A host whose LilyPond engraves anything without `oops` in it. */
function engraver(answer?: (source: string) => ScoreEngraving) {
  const asked: string[] = [];
  const engraveScore = async (source: string): Promise<ScoreEngraving> => {
    asked.push(source);
    if (answer) return answer(source);
    return source.includes("oops") ? { status: "failed", message: "syntax error, unexpected '}'", line: source.split("\n").findIndex((line) => line.includes("oops")) + 1, column: 3 } : { status: "engraved", svg: SVG };
  };
  return { ...host(), engraveScore, asked };
}

const sheet = () => document.querySelector<HTMLElement>(".lx-score-editor");
const code = () => EditorView.findFromDOM(sheet()!.querySelector<HTMLElement>(".cm-editor")!)!;
const status = () => sheet()!.querySelector(".lx-score-editor-status")!.textContent;

describe("music examples in the paper", () => {
  it("scans the environment and the command, their code never read as LaTeX", () => {
    const { constructs } = scanConstructs(PAPER, 0);
    const scores = constructs.filter((construct) => construct.kind === "score");
    expect(scores.map((score) => [PAPER.slice(score.body.from, score.body.to), score.options, score.inline])).toEqual([
      ["\n  c'4 d' e' f'\n", "staffsize=14", false],
      ["g'4 a'", "notime", true],
    ]);
    // The quotes of `c'4 d'` are pitches, not a closing quotation mark.
    expect(constructs.some((construct) => construct.kind === "symbol" && construct.from > scores[0].from && construct.to < scores[0].to)).toBe(false);
    expect(scanConstructs("\\begin{lilypond}\n c d", 0).constructs).toEqual([]);
  });

  it("keeps the first line and the `\\end` line out of the code a writer edits", () => {
    expect(scoreCode("\n  c d\n  ", false)).toEqual({ lead: "\n", text: "  c d", trail: "\n  " });
    expect(scoreCode("\n", false)).toEqual({ lead: "\n", text: "", trail: "\n" });
    expect(scoreCode(" c d ", false)).toEqual({ lead: "", text: " c d ", trail: "" });
    expect(scoreCode("c d", true)).toEqual({ lead: "", text: "c d", trail: "" });
  });

  it("draws each example as its engraving, sized against the line", async () => {
    const visual = engraver();
    const view = await visualView(PAPER, PAPER.indexOf("Before"), visual);
    await vi.waitFor(() => expect(view.contentDOM.querySelectorAll(".lx-tex-score.is-engraved")).toHaveLength(2));
    expect(view.contentDOM.textContent).not.toContain("lilypond");
    const [block, inline] = view.contentDOM.querySelectorAll<HTMLElement>(".lx-tex-score");
    expect(block.classList.contains("is-block")).toBe(true);
    // 172.5 points of music on a 345 point line.
    expect(block.querySelector("img")!.style.width).toBe("50%");
    expect(inline.querySelector("img")!.style.height).toBe("4em");
    expect(visual.asked[0]).toContain("#(set-global-staff-size 14.00)");
    expect(visual.asked[0].endsWith("{\n  c'4 d' e' f'\n}\n")).toBe(true);
  });

  it("says why an example is not engraved, and asks again once it may be", async () => {
    let trusted = false;
    const visual = engraver(() => (trusted ? { status: "engraved", svg: SVG } : { status: "untrusted" }));
    // Its own notes: an engraving is kept by the file it came from.
    const view = await visualView(PAPER.replaceAll("'", ","), PAPER.indexOf("Before"), visual);
    await vi.waitFor(() => expect(view.contentDOM.querySelector(".lx-tex-score.is-waiting")?.textContent ?? "").toContain("Allow shell escape"));
    trusted = true;
    view.contentDOM.dispatchEvent(new FocusEvent("blur"));
    view.focus();
    await vi.waitFor(() => expect(view.contentDOM.querySelectorAll(".lx-tex-score.is-engraved")).toHaveLength(2));
  });

  it("opens the code under the example on a click, and types into the paper", async () => {
    const view = await visualView(PAPER, PAPER.indexOf("Before"), engraver());
    await vi.waitFor(() => expect(view.contentDOM.querySelector(".lx-tex-score.is-engraved")).not.toBeNull());
    const example = view.contentDOM.querySelector<HTMLElement>(".lx-tex-score")!;
    example.dispatchEvent(new MouseEvent("mouseup", { button: 0, bubbles: true }));
    expect(view.state.field(scoreEditing)).toBe(PAPER.indexOf("\\begin{lilypond}"));
    expect(code().state.doc.toString()).toBe("  c'4 d' e' f'");
    // The caret under the example never opened its source in place.
    expect(view.contentDOM.textContent).not.toContain("lilypond");

    code().dispatch({ changes: { from: code().state.doc.length, insert: " g'1" } });
    expect(view.state.doc.toString()).toContain("\\begin{lilypond}[staffsize=14]\n  c'4 d' e' f' g'1\n\\end{lilypond}");
    // The paper's own undo takes the typing back, in the paper and in the sheet.
    undo(view);
    expect(view.state.doc.toString()).toBe(PAPER);
    expect(code().state.doc.toString()).toBe("  c'4 d' e' f'");

    press(code(), "Escape");
    expect(sheet()).toBeNull();
    expect(view.state.field(scoreEditing)).toBeNull();
  });

  it("names the line LilyPond stopped at, counted in the code as shown", async () => {
    const view = await visualView(PAPER, PAPER.indexOf("Before"), engraver());
    view.dispatch({ effects: editScore.of(PAPER.indexOf("\\begin{lilypond}")) });
    code().dispatch({ changes: { from: code().state.doc.length, insert: "\n  oops }" } });
    await vi.waitFor(() => expect(status()).toBe("Line 2: syntax error, unexpected '}'"), { timeout: 2_000 });
    expect(sheet()!.querySelector(".lx-score-editor-complaint")?.textContent).toBe("  oops }");
    sheet()!.querySelector<HTMLElement>(".lx-score-editor-status")!.click();
    expect(code().state.selection.main.head).toBe(code().state.doc.line(2).from + 2);
    // The music above keeps its last engraving while the code is wrong.
    expect(view.contentDOM.querySelector(".lx-tex-score img")).not.toBeNull();
  });

  it("opens the example beside the caret with ⌘↩, and closes when the example goes", async () => {
    const after = PAPER.indexOf("\\end{lilypond}") + "\\end{lilypond}".length + 1;
    const view = await visualView(PAPER, after, engraver());
    expect(press(view, "Enter", { ctrlKey: true })).toBe(true);
    expect(sheet()).not.toBeNull();
    const score = scoreAt(view.state, view.state.field(scoreEditing)!)!;
    view.dispatch({ changes: { from: score.from, to: score.to } });
    expect(sheet()).toBeNull();
    // Elsewhere the key is left to whoever else wants it.
    view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf("Before") } });
    expect(press(view, "Enter", { ctrlKey: true })).toBe(false);
  });

  it("starts an empty example on a line of its own", async () => {
    const empty = "\\begin{document}\n\\begin{lilypond}\n\\end{lilypond}\n\\end{document}";
    const view = await visualView(empty, empty.length, engraver());
    view.dispatch({ effects: editScore.of(empty.indexOf("\\begin{lilypond}")) });
    code().dispatch({ changes: { from: 0, insert: "c'1" } });
    expect(view.state.doc.toString()).toContain("\\begin{lilypond}\nc'1\n\\end{lilypond}");
  });
});
