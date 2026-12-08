/**
 * Opening a figure's source file in the program the system has for it, from
 * the PDF, a source line or the project tree (docs/editable-figures.md). The
 * host opens drawing formats, opens an SVG once the user agrees, and only
 * reveals any other file.
 */
/** File types opened on a double-click in the tree. SVG is left out: Lattice previews it itself. */
const DRAWING_FILE = /\.(?:reactio|cdxml|cdx|drawio|dio|ipe|excalidraw|ggb|odg)$/i;
const BESIDE_DRAWING = /\.(?:reactio|cdxml|cdx|svg|drawio|dio|ipe|excalidraw|ggb|odg|ly)$/i;
const SCORE_FILE = /\.ly$/i;

export const isDrawingFile = (path: string) => DRAWING_FILE.test(path);

const run = () => import("./figure-source-run");

/**
 * A music example's source is a LilyPond score. It opens in the score editor
 * installed on this machine (Frescobaldi), where the music is engraved beside
 * the text as it is written; saving there engraves the example here again.
 * Without one, a score is text, which Lattice edits itself: whatever shows
 * project files (the file tree) says how one opens here, and with nothing
 * showing them the host reveals the score like any other file it has no
 * program for.
 */
let openScore: ((path: string) => void) | null = null;

/** Opens scores with `open`, where no score editor takes them, until the returned function is called. */
export function openScoresWith(open: (path: string) => void): () => void {
  openScore = open;
  return () => { if (openScore === open) openScore = null; };
}

export const openFigureSource = (source: string): Promise<void> => {
  if (!SCORE_FILE.test(source)) return run().then((module) => module.openFigureSource(source));
  return run().then(async (module) => {
    if (await module.openScoreInEditor(source)) return;
    if (openScore) openScore(source);
    else await module.openFigureSource(source);
  });
};

/** Opens the drawing the first of these entry files that is a figure was made from; false when none is. */
export const openDrawingOf = (...entryPaths: string[]): Promise<boolean> => run().then((module) => module.openDrawingOf(...entryPaths));

/** A name as a drawing tool writes it for LaTeX: no extension, other characters as `_`. */
const figureStem = (name: string) => name.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "");

/**
 * The entry `.tex` of the figure a `.tex` or `.pdf` in the tree belongs to,
 * when a drawing lies beside it under the same stem; null for any other file.
 */
export function figureEntryBeside(path: string, projectPaths: readonly string[]): string | null {
  if (!/\.(?:tex|pdf)$/i.test(path)) return null;
  const folder = path.slice(0, path.lastIndexOf("/") + 1);
  const name = path.slice(folder.length);
  const stem = name.replace(/\.[^.]*$/, "");
  const entry = `${folder}${stem}.tex`;
  if (!projectPaths.includes(entry)) return null;
  const hasDrawing = projectPaths.some((other) => (
    BESIDE_DRAWING.test(other) && other.startsWith(folder) && !other.slice(folder.length).includes("/")
    && figureStem(other.slice(folder.length)) === stem
  ));
  return hasDrawing ? entry : null;
}
