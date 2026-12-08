/**
 * A music example written in the paper (lyluatex's `lilypond` environment or
 * `\lilypond{…}`), drawn as its engraving where its code stands. LilyPond
 * engraves it in the background (score-source.ts writes the file, the host
 * runs it) and the picture replaces the code; a click opens the code beside
 * it for editing (visual-score-editor.ts), and the picture follows the edits.
 *
 * A picture already on the page stays until its successor is ready, so an
 * example being edited never blinks back to an empty box; what could not be
 * engraved says why in a line, in place of the music or under the last of it.
 */
import { StateEffect, type EditorState } from "@codemirror/state";
import { EditorView, WidgetType } from "@codemirror/view";
import { msg } from "@lingui/core/macro";
import { hostErrorMessage } from "../../../app-utils";
import { i18n } from "../../../i18n";
import { element } from "../../dom-utils";
import type { LatexVisualHost, ScoreEngraving } from "../latex-visual-switch";
import { preambleOf } from "./visual-environments";
import { bodyPlace, scoreFile, scorePage, type ScoreFile, type ScorePage, type ScoreSnippet } from "./score-source";

/** Open the code of the example that starts at this position, or close the one open (null). */
export const editScore = StateEffect.define<number | null>();

/** What an example draws: its picture with its size in points, or why there is none. */
export type ScorePicture =
  | { status: "engraved"; url: string; width: number; height: number }
  | Exclude<ScoreEngraving, { status: "engraved" }>;

type Engrave = NonNullable<LatexVisualHost["engraveScore"]>;

/** How long typing rests before an example is engraved again. */
export const ENGRAVE_AFTER = 320;
/** Pictures kept, by the file they were engraved from: a paper's examples as they scroll past. */
const KEPT = 160;
const requests = new Map<string, Promise<ScorePicture>>();
const pictures = new Map<string, ScorePicture>();
/** Examples that wait on something outside their code (the project's trust, LilyPond itself): asked again when that may have changed. */
const waiting = new Set<() => void>();

function pictureOf(engraving: ScoreEngraving | null): ScorePicture {
  // A host that does not engrave (the classic app, a test page) answers nothing.
  if (!engraving) return { status: "missing" };
  if (engraving.status !== "engraved") return engraving;
  const size = /<svg\b[^>]*?\bwidth="([\d.]+)(?:pt)?"[^>]*?\bheight="([\d.]+)(?:pt)?"/.exec(engraving.svg.slice(0, 600));
  // eslint-disable-next-line lingui/no-unlocalized-strings -- a URL scheme
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(engraving.svg)}`;
  return { status: "engraved", url, width: size ? Number(size[1]) : 0, height: size ? Number(size[2]) : 0 };
}

/** The picture of `source`, a whole LilyPond file; one engraving however many ask. */
export function engraveScore(engrave: Engrave, source: string): Promise<ScorePicture> {
  const known = requests.get(source);
  if (known) return known;
  const request = engrave(source).then(pictureOf, (error: unknown): ScorePicture => (
    { status: "failed", message: hostErrorMessage(error), line: null, column: null }
  )).then((picture) => {
    if (picture.status === "untrusted" || picture.status === "missing") requests.delete(source);
    else {
      pictures.set(source, picture);
      if (pictures.size > KEPT) {
        const oldest = pictures.keys().next().value!;
        pictures.delete(oldest);
        requests.delete(oldest);
      }
      if (picture.status === "engraved") retryWaitingScores();
    }
    return picture;
  });
  requests.set(source, request);
  return request;
}

/** The picture of `source` if it has been engraved in this session. */
export const engravedScore = (source: string): ScorePicture | undefined => pictures.get(source);

/** How long examples left waiting go unasked while the writer only moves about the page. */
const ASK_AGAIN_AFTER = 2000;
let asked = 0;

/**
 * Ask again for every example left waiting: the project's settings may have
 * changed. `passing` is a call from the writer's ordinary moves about the
 * page, which asks at most every two seconds; asking is one read of the
 * project's settings while nothing has changed.
 */
export function retryWaitingScores(passing = false) {
  if (!waiting.size || (passing && Date.now() - asked < ASK_AGAIN_AFTER)) return;
  asked = Date.now();
  const asking = [...waiting];
  waiting.clear();
  for (const ask of asking) ask();
}

/** Why an example is not engraved, in a line; `lead` is how many lines of the body come before the code a writer sees. */
export function scoreComplaint(picture: ScorePicture, file: ScoreFile, body: string, lead: number): string {
  switch (picture.status) {
    case "engraved": return "";
    case "untrusted": return i18n._(msg`Turn on Allow shell escape in this project's settings to see this example engraved.`);
    case "missing": return i18n._(msg`Install LilyPond to see this example engraved.`);
    case "failed": {
      const place = bodyPlace(file, body, picture.line, picture.column);
      const line = place ? Math.max(1, place.line - lead + 1) : 0;
      const message = picture.message || i18n._(msg`LilyPond could not engrave this.`);
      return place ? i18n._(msg`Line ${line}: ${message}`) : message;
    }
  }
}

/** The lines of `body` before the code a writer sees: the rest of the `\begin` line. */
export const leadLines = (body: string): number => (/^[ \t]*\n/.test(body) ? 1 : 0);

let pageRead: { preamble: string; page: ScorePage } | null = null;
/** What the document's preamble sets for its examples; read again only when the preamble changes. */
function scorePageOf(state: EditorState): ScorePage {
  const preamble = state.sliceDoc(0, preambleOf(state)?.to ?? 0);
  if (pageRead?.preamble !== preamble) pageRead = { preamble, page: scorePage(preamble) };
  return pageRead.page;
}

/** The example at `construct` as a file to engrave. */
export function scoreFileOf(state: EditorState, construct: { body: { from: number; to: number }; options: string; inline: boolean }): { file: ScoreFile; snippet: ScoreSnippet } {
  const snippet = { body: state.sliceDoc(construct.body.from, construct.body.to), options: construct.options, inline: construct.inline };
  return { file: scoreFile(snippet, scorePageOf(state)), snippet };
}

/** The widget for a scanned example; `offset` is where its source starts in the range the widget replaces. */
export function scoreWidget(
  state: EditorState, construct: { body: { from: number; to: number }; options: string; inline: boolean }, offset: number, block: boolean,
  host: LatexVisualHost,
): ScoreWidget {
  const { file, snippet } = scoreFileOf(state, construct);
  return new ScoreWidget(file, snippet.body, construct.inline, block, scorePageOf(state).fontSize, offset, host.engraveScore ?? null);
}

type Drawn = { source: string; timer: ReturnType<typeof setTimeout> | undefined; slow: ReturnType<typeof setTimeout> | undefined };
const drawn = new WeakMap<HTMLElement, Drawn>();
const heights = new Map<string, number>();

export class ScoreWidget extends WidgetType {
  constructor(
    readonly file: ScoreFile,
    readonly body: string,
    readonly inline: boolean,
    /** Set on lines of its own, as a block. */
    readonly block: boolean,
    /** The text's size in points: an example in a line is sized against it. */
    readonly fontSize: number,
    /** Where, from the start of the region, the example's source starts. */
    readonly offset: number,
    readonly engrave: Engrave | null,
  ) {
    super();
  }

  eq(other: ScoreWidget): boolean {
    return other.file.source === this.file.source && other.file.lineWidth === this.file.lineWidth && other.block === this.block
      && other.inline === this.inline && other.offset === this.offset && other.fontSize === this.fontSize;
  }

  toDOM(): HTMLElement {
    const dom: HTMLElement = element(this.block ? "div" : "span", "lx-tex-score");
    dom.classList.toggle("is-block", this.block);
    dom.setAttribute("role", "button");
    dom.setAttribute("aria-label", i18n._(msg`Music example. Click to edit its LilyPond code.`));
    dom.addEventListener("mousedown", (event) => {
      if (event.button === 0) event.preventDefault();
    });
    dom.addEventListener("mouseup", (event) => {
      if (event.button !== 0) return;
      const view = EditorView.findFromDOM(dom);
      // Read when clicked: a widget kept across edits keeps its first DOM, not its first offset.
      const offset = Number(dom.dataset.offset ?? 0);
      if (view) view.dispatch({ effects: editScore.of(view.posAtDOM(dom) + offset) });
    });
    this.show(dom, 0);
    return dom;
  }

  /** The same example, edited: its picture stays until the new one is engraved. */
  updateDOM(dom: HTMLElement): boolean {
    if (!drawn.has(dom) || dom.classList.contains("is-block") !== this.block) return false;
    this.show(dom, ENGRAVE_AFTER);
    return true;
  }

  private show(dom: HTMLElement, wait: number) {
    const { source } = this.file;
    const state = drawn.get(dom) ?? { source: "", timer: undefined, slow: undefined };
    drawn.set(dom, state);
    dom.dataset.offset = String(this.offset);
    if (state.source === source) return;
    state.source = source;
    clearTimeout(state.timer);
    clearTimeout(state.slow);
    const ready = pictures.get(source);
    if (ready) return this.paint(dom, ready);
    if (!this.engrave) return this.paint(dom, { status: "missing" });
    const engrave = this.engrave;
    const ask = () => {
      // Said only of an example that takes a while: most are there before the eye asks.
      if (!dom.querySelector("img")) state.slow = setTimeout(() => this.note(dom, i18n._(msg`Engraving…`), "is-loading"), 450);
      void engraveScore(engrave, source).then((picture) => {
        if (drawn.get(dom)?.source !== source) return;
        clearTimeout(state.slow);
        this.paint(dom, picture);
        if (picture.status === "untrusted" || picture.status === "missing") {
          waiting.add(() => {
            if (!dom.isConnected || drawn.get(dom)?.source !== source) return;
            state.source = "";
            this.show(dom, 0);
          });
        }
      });
    };
    if (wait) state.timer = setTimeout(ask, wait);
    else ask();
  }

  private paint(dom: HTMLElement, picture: ScorePicture) {
    if (picture.status === "engraved") {
      const image = dom.querySelector("img") ?? element("img", "lx-tex-score-picture");
      image.alt = "";
      image.draggable = false;
      if (image.getAttribute("src") !== picture.url) image.src = picture.url;
      // On its own lines, the share of the line the music takes; in a line of text, its size against the text's.
      if (this.block) image.style.width = picture.width ? `${Math.min(100, (picture.width / this.file.lineWidth) * 100).toFixed(2)}%` : "";
      else image.style.height = picture.height ? `${(picture.height / this.fontSize).toFixed(3)}em` : "";
      dom.replaceChildren(image);
      this.settle(dom, "is-engraved");
      image.addEventListener("load", () => this.measured(dom), { once: true });
      return;
    }
    this.note(dom, scoreComplaint(picture, this.file, this.body, leadLines(this.body)), picture.status === "failed" ? "is-failed" : "is-waiting");
  }

  /** A line under the last picture, or in place of one there never was. */
  private note(dom: HTMLElement, text: string, state: string) {
    const note = dom.querySelector<HTMLElement>(".lx-tex-score-note") ?? element("span", "lx-tex-score-note");
    note.textContent = text;
    if (!note.isConnected) dom.append(note);
    this.settle(dom, state);
  }

  private settle(dom: HTMLElement, state: string) {
    dom.classList.remove("is-loading", "is-engraved", "is-failed", "is-waiting");
    dom.classList.add(state);
    this.measured(dom);
  }

  private measured(dom: HTMLElement) {
    const view = EditorView.findFromDOM(dom);
    view?.requestMeasure();
    if (!this.block) return;
    const { source } = this.file;
    requestAnimationFrame(() => {
      const height = dom.isConnected ? dom.getBoundingClientRect().height : 0;
      if (!height) return;
      heights.set(source, height);
      if (heights.size > KEPT * 4) heights.delete(heights.keys().next().value!);
    });
  }

  destroy(dom: HTMLElement) {
    const state = drawn.get(dom);
    clearTimeout(state?.timer);
    clearTimeout(state?.slow);
    drawn.delete(dom);
  }

  get estimatedHeight(): number {
    return this.block ? heights.get(this.file.source) ?? 96 : -1;
  }

  ignoreEvent(): boolean {
    return true;
  }
}
