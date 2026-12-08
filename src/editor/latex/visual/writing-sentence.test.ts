import { describe, expect, it } from "vitest";
import { countWords, sentenceAt, sentences } from "./writing-sentence";

const cut = (text: string) => sentences(text).map(({ from, to }) => text.slice(from, to));

describe("the sentence being written", () => {
  it("ends a sentence at its punctuation and closing quotes", () => {
    expect(cut("The figure returns. It is never the same! ``Is it?'' Yes.")).toEqual([
      "The figure returns.", "It is never the same!", "``Is it?''", "Yes.",
    ]);
  });

  it("keeps the notes hung on a sentence with it", () => {
    const text = "The spacing changes.\\autocite[311]{kerman1980} Nothing hurries.\\footnote{Not even here. Truly.} Last";
    expect(cut(text)).toEqual([
      "The spacing changes.\\autocite[311]{kerman1980}", "Nothing hurries.\\footnote{Not even here. Truly.}", "Last",
    ]);
  });

  it("reads through abbreviations, initials, math and comments", () => {
    expect(cut("See op. 19, mm. 4--7, cf. the sketch. Then J. S. Bach wrote.")).toEqual([
      "See op. 19, mm. 4--7, cf. the sketch.", "Then J. S. Bach wrote.",
    ]);
    expect(cut("A ratio of $1.5. X$ holds here % not. A comment\nand on. Next one.")).toEqual([
      "A ratio of $1.5. X$ holds here % not. A comment\nand on.", "Next one.",
    ]);
    expect(cut("\\autocite[cf.][12]{a} opens. B.")).toEqual(["\\autocite[cf.][12]{a} opens.", "B."]);
  });

  it("finds the sentence around the caret, and the one just finished while nothing follows", () => {
    const text = "One here. Two there. ";
    const at = (offset: number) => {
      const found = sentenceAt(text, offset);
      return found && text.slice(found.from, found.to);
    };
    expect(at(0)).toBe("One here.");
    expect(at(text.indexOf("."))).toBe("One here.");
    expect(at(text.indexOf(".") + 1)).toBe("One here.");
    expect(at(text.indexOf("Two"))).toBe("Two there.");
    expect(at(text.length)).toBe("Two there.");
    expect(sentenceAt("   ", 1)).toBeNull();
  });
});

describe("a document's words", () => {
  it("counts the body's prose, not its commands, keys, math or comments", () => {
    const source = [
      "\\documentclass{article}", "\\title{Not counted here}", "\\begin{document}",
      "\\section{Stillness and return}", "The figure's return is well-known.\\autocite[311]{kerman1980} % a comment here",
      "It lasts $x^2 + y$ bars, see Example~\\ref{ex:one}.", "\\begin{example}\\caption{The opening}\\label{ex:one}\\end{example}",
      "\\end{document}", "after the end",
    ].join("\n");
    // Stillness and return (3) + The figure's return is well-known (5) + It lasts bars see Example (5) + The opening (2)
    expect(countWords(source)).toBe(15);
    expect(countWords("plain words only")).toBe(3);
    expect(countWords("")).toBe(0);
  });
  it("leaves a music example's notes out of the count", () => {
    expect(countWords("One \\lilypond[notime]{c'4 d'} two.\n\\begin{lilypond}[staffsize=14]\n  \\clef treble c d e % a comment\n\\end{lilypond}\nThree.")).toBe(3);
  });
});
