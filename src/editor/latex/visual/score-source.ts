/* eslint-disable lingui/no-unlocalized-strings -- LilyPond and LaTeX source, none of it interface text */
/**
 * A music example written in the paper (lyluatex's `lilypond` environment or
 * `\lilypond{…}` command) as the whole LilyPond file the editor has engraved
 * to draw it in place. The file follows what lyluatex writes during the
 * build (the staff size it takes from the text's size, the line as wide as
 * the column, a few notes wrapped in braces as a fragment), so the example
 * on the page breaks and sits as it will in the PDF. What a document sets
 * with TeX the editor cannot run is read from the common ways of writing it
 * and guessed at otherwise: the PDF is the build's, this is its sketch.
 */

/** A music example as written: the code, its `[options]`, and whether it sits in a line of text. */
export type ScoreSnippet = { body: string; options: string; inline: boolean };

/** What the document's preamble sets for every example in it. */
export type ScorePage = {
  /** The text's size in points. */
  fontSize: number;
  /** `\linewidth` in points, as near as the preamble tells. */
  lineWidth: number;
  /** The options lyluatex was loaded with, and those set after. */
  options: ReadonlyMap<string, string>;
};

/** The file to engrave, and where the writer's code sits in it. */
export type ScoreFile = {
  source: string;
  /** The line of `source` (from 1) the body's first line is on, and how far into it the body starts. */
  bodyLine: number;
  bodyColumn: number;
  /** The width the music was set to, in points: the picture is drawn against it. */
  lineWidth: number;
};

const POINTS: Record<string, number> = { pt: 1, bp: 72.27 / 72, in: 72.27, cm: 72.27 / 2.54, mm: 72.27 / 25.4, pc: 12, sp: 1 / 65536 };
const PAPERS: Record<string, number> = { letterpaper: 8.5 * 72.27, a4paper: 210 * (72.27 / 25.4), a5paper: 148 * (72.27 / 25.4), b5paper: 176 * (72.27 / 25.4), legalpaper: 8.5 * 72.27, executivepaper: 7.25 * 72.27 };
/** The standard classes' text width in one column, by the text's size. */
const CLASS_WIDTH: Record<number, number> = { 10: 345, 11: 360, 12: 390 };

/** `key=value, flag, {braced, value}` as a map; a flag's value is the empty string. */
export function scoreOptions(text: string): Map<string, string> {
  const options = new Map<string, string>();
  let depth = 0;
  let start = 0;
  const take = (end: number) => {
    const part = text.slice(start, end).trim();
    start = end + 1;
    if (!part) return;
    const equals = part.indexOf("=");
    const key = (equals < 0 ? part : part.slice(0, equals)).trim();
    const value = equals < 0 ? "" : part.slice(equals + 1).trim().replace(/^\{([\s\S]*)\}$/, "$1");
    if (key) options.set(key, value);
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === "{") depth++;
    else if (char === "}") depth--;
    else if (char === "," && depth === 0) take(index);
  }
  take(text.length);
  return options;
}

/** A TeX length in points: `12pt`, `6.5in`, `0.8\linewidth`; null when it is neither. */
function points(length: string, lineWidth: number): number | null {
  const share = /^([\d.]*)\s*\\(?:linewidth|textwidth|columnwidth|hsize)$/.exec(length.trim());
  if (share) return (share[1] ? Number(share[1]) : 1) * lineWidth;
  const fixed = /^([\d.]+)\s*(pt|bp|in|cm|mm|pc|sp)$/.exec(length.trim());
  const value = fixed ? Number(fixed[1]) * POINTS[fixed[2]] : NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}

const uncommented = (text: string) => text.replace(/(^|[^\\])%.*$/gm, "$1");

/** The text width a preamble's class and geometry give: letter or A4 paper less its side margins. */
function textWidth(preamble: string, classOptions: string, fontSize: number): number {
  const geometry = [...preamble.matchAll(/\\usepackage\s*\[([^\]]*)\]\s*\{geometry\}|\\geometry\s*\{([^}]*)\}/g)]
    .map((match) => match[1] ?? match[2]).join(",");
  const settings = scoreOptions(`${classOptions},${geometry}`);
  const paperName = [...settings.keys()].find((key) => key in PAPERS);
  const paper = points(settings.get("paperwidth") ?? "", 0) ?? PAPERS[paperName ?? "letterpaper"];
  const width = points(settings.get("textwidth") ?? settings.get("width") ?? "", 0);
  if (width) return width;
  const side = (...names: string[]) => names.map((name) => points(settings.get(name) ?? "", 0)).find((value) => value != null) ?? null;
  const left = side("left", "lmargin", "inner", "hmargin", "margin");
  const right = side("right", "rmargin", "outer", "hmargin", "margin");
  if (left != null || right != null) return Math.max(72, paper - (left ?? right!) - (right ?? left!));
  return CLASS_WIDTH[Math.round(fontSize)] ?? CLASS_WIDTH[10];
}

/** What `text`'s preamble (or all of it, for a file with none) sets for its music examples. */
export function scorePage(text: string): ScorePage {
  const preamble = uncommented(text.split("\\begin{document}")[0]);
  const documentClass = /\\documentclass\s*(?:\[([^\]]*)\])?/.exec(preamble);
  const classOptions = documentClass?.[1] ?? "";
  const size = /(?:^|,)\s*(\d+(?:\.\d+)?)pt\s*(?:,|$)/.exec(classOptions);
  const fontSize = size ? Number(size[1]) : 10;
  const options = new Map<string, string>();
  const loaded = /\\usepackage\s*\[([^\]]*)\]\s*\{lyluatex\}/.exec(preamble);
  if (loaded) for (const [key, value] of scoreOptions(loaded[1])) options.set(key, value);
  for (const match of preamble.matchAll(/\\setluaoption\s*\{ly\}\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) options.set(match[1].trim(), match[2].trim());
  return { fontSize, lineWidth: textWidth(preamble, classOptions, fontSize), options };
}

/** lyluatex's own reading of a switch: set alone or to `true` it is on, `nokey` or `false` turns it off. */
function flag(options: ReadonlyMap<string, string>, key: string): boolean | null {
  const value = options.get(key);
  if (value !== undefined) return value !== "false";
  return options.has(`no${key}`) ? false : null;
}

/** Whether lyluatex would set the code as it stands: a score of its own, not a few notes to wrap. */
const STANDS_ALONE = /\\(?:book|header|layout|paper|score)/;

/** `snippet` as the file LilyPond engraves, for a document whose preamble reads as `page`. */
export function scoreFile(snippet: ScoreSnippet, page: ScorePage): ScoreFile {
  const options = new Map([...page.options, ...scoreOptions(snippet.options)]);
  const number = (key: string) => {
    const value = Number(options.get(key));
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  // The text's size over 0.6, as lyluatex sizes a staff; in a line of text, two thirds of that.
  const staff = number("staffsize") ?? page.fontSize / 0.6;
  const staffSize = snippet.inline ? number("inline-staffsize") ?? staff / 1.5 : staff;
  const lineWidth = points(options.get("line-width") ?? "", page.lineWidth) ?? page.lineWidth;
  const indent = points(options.get("indent") ?? "", page.lineWidth) ?? 0;
  const ragged = flag(options, "ragged-right");
  const noStaff = flag(options, "nostaff") === true;
  const noTime = flag(options, "notime") === true;
  const staffProperties = [
    noStaff || flag(options, "noclef") === true ? '\\context { \\Staff \\remove "Clef_engraver" }' : "",
    noTime || flag(options, "notiming") === true ? "\\context { \\Score timing = ##f }" : "",
    noStaff || noTime || flag(options, "notimesig") === true ? '\\context { \\Staff \\remove "Time_signature_engraver" }' : "",
    noStaff || flag(options, "nostaffsymbol") === true ? '\\context { \\Staff \\remove "Staff_symbol_engraver" }' : "",
  ].filter(Boolean).join(" ");
  const language = options.get("language");
  const width = lineWidth.toFixed(2);
  const header = [
    `\\version "${options.get("ly-version") || "2.18.2"}"`,
    language && language !== "false" ? `\\language "${language.replace(/[^A-Za-z]/g, "")}"` : "",
    `#(set-global-staff-size ${staffSize.toFixed(2)})`,
    // One page as wide as the line and tall enough for any example: the picture is cropped to the music.
    `#(set! paper-alist (cons '("lattice-example" . (cons (* ${width} pt) (* 4000 pt))) paper-alist))`,
    '\\header { copyright = "" tagline = ##f }',
    `\\paper { #(set-paper-size "lattice-example") left-margin = 0\\pt line-width = ${width}\\pt indent = ${indent.toFixed(2)}\\pt`
      + `${ragged === null ? "" : ` ragged-right = ##${ragged ? "t" : "f"}`} ragged-bottom = ##t ragged-last-bottom = ##t`
      + " oddHeaderMarkup = ##f evenHeaderMarkup = ##f oddFooterMarkup = ##f evenFooterMarkup = ##f }",
    `\\layout { ${staffProperties} }`,
  ].filter(Boolean);
  const written = options.get("relative");
  const relative = written === undefined || written === "false" ? null : written === "" ? 1 : Number(written) || 0;
  const fragment = !STANDS_ALONE.test(snippet.body) && (relative !== null || flag(options, "fragment") !== false);
  const octave = relative === null ? "" : (relative < 0 ? "," : "'").repeat(Math.min(6, Math.abs(Math.trunc(relative))));
  const prefix = !fragment ? "" : relative === null ? "{" : `\\relative c${octave} {`;
  return {
    source: `${header.join("\n")}\n${prefix}${snippet.body}${fragment ? "}" : ""}\n`,
    bodyLine: header.length + 1,
    bodyColumn: prefix.length,
    lineWidth,
  };
}

/** A place LilyPond named in the file, as a place in the body: its line and column from 0; null when it is not in the body. */
export function bodyPlace(file: ScoreFile, body: string, line: number | null, column: number | null): { line: number; column: number } | null {
  if (line == null) return null;
  const bodyLine = line - file.bodyLine;
  if (bodyLine < 0 || bodyLine >= body.split("\n").length) return null;
  const at = Math.max(0, (column ?? 1) - 1 - (bodyLine === 0 ? file.bodyColumn : 0));
  return { line: bodyLine, column: at };
}
