import { describe, expect, it } from "vitest";
import { bodyPlace, scoreFile, scoreOptions, scorePage } from "./score-source";

const PREAMBLE = String.raw`\documentclass[12pt]{article}
\usepackage[letterpaper,margin=1in]{geometry}
% \usepackage[staffsize=30]{lyluatex}
\usepackage[staffsize=17, language=english]{lyluatex}
\setluaoption{ly}{ragged-right}{true}
\begin{document}
\usepackage[staffsize=99]{lyluatex}`;

describe("a music example's LilyPond file", () => {
  it("reads options as lyluatex writes them: flags, values and braced lists", () => {
    expect([...scoreOptions("staffsize=17, notime,include_header={a,b} , noclef = true")]).toEqual([
      ["staffsize", "17"], ["notime", ""], ["include_header", "a,b"], ["noclef", "true"],
    ]);
    expect(scoreOptions("").size).toBe(0);
  });

  it("reads the text's size, the line's width and the package's options from the preamble", () => {
    const page = scorePage(PREAMBLE);
    expect(page.fontSize).toBe(12);
    // Letter paper less an inch each side.
    expect(page.lineWidth).toBeCloseTo(6.5 * 72.27, 1);
    expect([...page.options]).toEqual([["staffsize", "17"], ["language", "english"], ["ragged-right", "true"]]);
  });

  it("falls back on the standard classes' widths, and on ten points", () => {
    expect(scorePage("\\documentclass{article}")).toMatchObject({ fontSize: 10, lineWidth: 345 });
    expect(scorePage("\\documentclass[11pt,a4paper]{report}")).toMatchObject({ fontSize: 11, lineWidth: 360 });
    expect(scorePage("\\documentclass{article}\\usepackage[textwidth=5in]{geometry}").lineWidth).toBeCloseTo(361.35, 1);
    expect(scorePage("\\documentclass[a4paper]{article}\\geometry{left=3cm,right=2cm}").lineWidth).toBeCloseTo((210 - 50) * 72.27 / 25.4, 1);
    expect(scorePage("")).toMatchObject({ fontSize: 10, lineWidth: 345 });
  });

  it("wraps a few notes as a fragment, sized from the text as lyluatex sizes it", () => {
    const file = scoreFile({ body: "\n  c'4 d' e' f'\n", options: "", inline: false }, scorePage("\\documentclass[12pt]{article}"));
    expect(file.source).toContain("#(set-global-staff-size 20.00)");
    expect(file.source).toContain("line-width = 390.00\\pt");
    expect(file.source.endsWith("{\n  c'4 d' e' f'\n}\n")).toBe(true);
    expect(file.source.split("\n")[file.bodyLine - 1]).toBe("{");
    expect(file.bodyColumn).toBe(1);
  });

  it("leaves a whole score as written, and takes the example's options over the package's", () => {
    const page = scorePage(PREAMBLE);
    const whole = scoreFile({ body: "\n\\score { c'1 }\n", options: "staffsize=14,noragged-right", inline: false }, page);
    expect(whole.source.endsWith("\\layout {  }\n\n\\score { c'1 }\n\n")).toBe(true);
    expect(whole.bodyColumn).toBe(0);
    expect(whole.source).toContain("#(set-global-staff-size 14.00)");
    expect(whole.source).toContain('\\language "english"');
    expect(whole.source).toContain("ragged-right = ##t");
    expect(scoreFile({ body: "c", options: "ragged-right=false", inline: false }, page).source).toContain("ragged-right = ##f");
  });

  it("sets an example in a line of text at two thirds the size, and relative to the octave asked for", () => {
    const page = scorePage("\\documentclass[12pt]{article}");
    const inline = scoreFile({ body: "c d e", options: "relative=2,notime", inline: true }, page);
    expect(inline.source).toContain("#(set-global-staff-size 13.33)");
    expect(inline.source.endsWith("\\relative c'' {c d e}\n")).toBe(true);
    expect(inline.source).toContain("\\context { \\Score timing = ##f }");
    expect(inline.source).toContain('\\remove "Time_signature_engraver"');
    expect(scoreFile({ body: "c", options: "relative", inline: false }, page).source).toContain("\\relative c' {c}");
    expect(scoreFile({ body: "c", options: "nofragment", inline: false }, page).source.endsWith("\nc\n")).toBe(true);
    expect(scoreFile({ body: "c", options: "line-width=0.5\\linewidth", inline: false }, page).lineWidth).toBe(195);
  });

  it("places what LilyPond names in the writer's own code", () => {
    const body = "\n  c'4 d' }\n";
    const file = scoreFile({ body, options: "", inline: false }, scorePage(""));
    expect(bodyPlace(file, body, file.bodyLine + 1, 10)).toEqual({ line: 1, column: 9 });
    // The first line shares its line with the brace that opens the fragment.
    expect(bodyPlace(file, "c }", file.bodyLine, 4)).toEqual({ line: 0, column: 2 });
    expect(bodyPlace(file, body, 2, 1)).toBeNull();
    expect(bodyPlace(file, body, null, null)).toBeNull();
    expect(bodyPlace(file, body, file.bodyLine + 40, 1)).toBeNull();
  });
});
