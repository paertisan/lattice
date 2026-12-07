import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree, language } from "@codemirror/language";
import { highlightTree, tags, tagHighlighter } from "@lezer/highlight";
import { describe, expect, it } from "vitest";
import { immediateTextLanguageExtensions, loadTextLanguageExtensions } from "./editor-languages";
import { lilypond } from "./lilypond-language";

const names = tagHighlighter([
  { tag: tags.comment, class: "comment" },
  { tag: tags.string, class: "string" },
  { tag: tags.keyword, class: "keyword" },
  { tag: tags.special(tags.variableName), class: "command" },
  { tag: tags.number, class: "number" },
  { tag: tags.atom, class: "scheme" },
  { tag: tags.bracket, class: "bracket" },
  { tag: tags.operator, class: "operator" },
]);

/** Each highlighted stretch of `doc` with what it was read as. */
function tokens(doc: string): [string, string][] {
  const state = EditorState.create({ doc, extensions: [lilypond()] });
  const found: [string, string][] = [];
  highlightTree(ensureSyntaxTree(state, doc.length, 5000)!, names, (from, to, kind) => {
    found.push([doc.slice(from, to), kind]);
  });
  return found;
}

describe("LilyPond language", () => {
  it("tells a score's commands, durations and comments from its notes", () => {
    const found = tokens("\\relative c' { \\clef bass aes8\\pp r4. } % quiet\n");
    expect(found).toContainEqual(["\\relative", "keyword"]);
    expect(found).toContainEqual(["\\clef", "keyword"]);
    expect(found).toContainEqual(["\\pp", "command"]);
    expect(found).toContainEqual(["8", "number"]);
    expect(found).toContainEqual(["4.", "number"]);
    expect(found).toContainEqual(["% quiet", "comment"]);
    // Pitches and rests stay plain.
    expect(found.map(([text]) => text)).not.toContain("aes");
  });

  it("reads a block comment, a string and Scheme across lines", () => {
    const found = tokens("%{ one\ntwo %}\n\\header { title = \"Palais\" }\n#(set-global-staff-size\n  17)\n\\paper { ragged-right = ##t }\nc4\n");
    expect(found).toContainEqual(["%{ one", "comment"]);
    expect(found).toContainEqual(["two %}", "comment"]);
    expect(found).toContainEqual(["\"Palais\"", "string"]);
    expect(found).toContainEqual(["set-global-staff-size", "scheme"]);
    expect(found).toContainEqual(["17", "scheme"]);
    expect(found).toContainEqual(["##t", "scheme"]);
    // The expression closed with its parenthesis: what follows is music again.
    expect(found).toContainEqual(["\\paper", "keyword"]);
    expect(found.at(-1)).toEqual(["4", "number"]);
  });

  it("is the language of scores and of the definitions they include", async () => {
    const extensions = await loadTextLanguageExtensions("figures/opening.ly");
    const state = EditorState.create({ doc: "{ c' }", extensions });
    expect(state.facet(language)?.name).toBe("lilypond");
    expect(state.languageDataAt("commentTokens", 0)).toEqual([{ line: "%", block: { open: "%{", close: "%}" } }]);
    // Known from then on, so the next score is parsed on its first frame.
    expect(immediateTextLanguageExtensions("figures/Closing.LY")).toBe(extensions);
    const included = await loadTextLanguageExtensions("figures/motifs.ily");
    expect(EditorState.create({ extensions: included }).facet(language)?.name).toBe("lilypond");
    expect(immediateTextLanguageExtensions("early.txt")).toHaveLength(0);
  });
});
