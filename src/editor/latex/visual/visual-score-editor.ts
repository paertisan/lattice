/**
 * The code of a music example, opened beside its engraving. A click on an
 * example (visual-score.ts), or ⌘↩ with the caret on the line next to one,
 * sets a sheet under it holding only its LilyPond code, in the page's own
 * face and measure. Typing there is typing in the paper: every keystroke is
 * an edit of the document's own text (undone with the document's undo), and
 * the example above is engraved again when the typing rests, so the picture
 * on the page is the preview. One quiet line under the code says what
 * LilyPond could not read, by its line; nothing else is drawn.
 *
 * Escape or ⌘↩ puts the sheet away and the caret is where it was in the
 * text, which it never left; a press anywhere outside the sheet does the same.
 */
import { redo, undo, defaultKeymap, insertTab, indentLess } from "@codemirror/commands";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Annotation, EditorState, Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, keymap, placeholder, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { msg } from "@lingui/core/macro";
import { i18n } from "../../../i18n";
import { element } from "../../dom-utils";
import { lilypond } from "../../lilypond-language";
import type { LatexVisualHost } from "../latex-visual-switch";
import { bodyPlace } from "./score-source";
import { scanConstructs, type Construct } from "./visual-scan";
import "./latex-score.css";
import { ENGRAVE_AFTER, editScore, engraveScore, engravedScore, leadLines, retryWaitingScores, scoreComplaint, scoreFileOf, type ScorePicture } from "./visual-score";

type Score = Extract<Construct, { kind: "score" }>;

/** How far an example's code is read from its start. */
const REACH = 60_000;
/** The sheet's gap under the example, and the room it keeps from the editor's edges. */
const GAP = 10;
const EDGE = 12;
/** The least of the sheet that must show for it to stay open under an example scrolled away. */
const LEAST_HEIGHT = 96;
/** The tallest the sheet grows before its code scrolls inside it. */
const MOST_HEIGHT = 384;

/** The example whose source starts at `position`, read from the text there; null when none does. */
export function scoreAt(state: EditorState, position: number): Score | null {
  const text = state.sliceDoc(position, Math.min(state.doc.length, position + REACH));
  const environment = /^\\begin\s*\{lilypond\}/.test(text);
  if (!environment && !/^\\lilypond(?![A-Za-z@])/.test(text)) return null;
  const close = environment ? text.indexOf("\\end{lilypond}") : Math.min(text.length, 1_200);
  if (close < 0) return null;
  const { constructs } = scanConstructs(environment ? text.slice(0, close + "\\end{lilypond}".length) : text.slice(0, close), position);
  const found = constructs.find((construct) => construct.from === position && construct.kind === "score");
  return found?.kind === "score" ? found : null;
}

/** The code a writer edits: the body without the rest of the `\begin` line and the indent of the `\end` line. */
export function scoreCode(body: string, inline: boolean): { lead: string; text: string; trail: string } {
  if (inline) return { lead: "", text: body, trail: "" };
  const lead = /^[ \t]*\n/.exec(body)?.[0] ?? "";
  const rest = body.slice(lead.length);
  // `\end{lilypond}` keeps a line of its own, also after the first notes of an empty example.
  const trail = /\n[ \t]*$/.exec(rest)?.[0] ?? (lead ? "\n" : "");
  return { lead, text: rest.endsWith(trail) ? rest.slice(0, rest.length - trail.length) : rest, trail };
}

/** The example whose code is open, by where its source starts; it follows edits and closes when its example goes. */
export const scoreEditing = StateField.define<number | null>({
  create: () => null,
  update(value, transaction) {
    let next = value === null ? null : transaction.changes.mapPos(value, 1);
    for (const effect of transaction.effects) if (effect.is(editScore)) next = effect.value;
    return next !== null && scoreAt(transaction.state, next) ? next : null;
  },
});

/** An edit of the sheet's own text that came from the document (an undo, an edit elsewhere), not from typing in it. */
const fromDocument = Annotation.define<boolean>();
const markLine = StateEffect.define<number | null>();
const complaintLine = Decoration.line({ class: "lx-score-editor-complaint" });
/** The line LilyPond stopped at, marked in the code. */
const markedLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    let next = value.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (!effect.is(markLine)) continue;
      const line = effect.value;
      next = line === null || line < 1 || line > transaction.state.doc.lines ? Decoration.none : Decoration.set([complaintLine.range(transaction.state.doc.line(line).from)]);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/**
 * The code in the page's ink: commands a shade quieter than the notes they
 * shape, comments quieter still. No colour: the music above is the feedback.
 */
const quietCode = HighlightStyle.define([
  { tag: [tags.keyword, tags.special(tags.variableName), tags.operator, tags.bracket], color: "var(--text-secondary)" },
  { tag: [tags.comment, tags.atom], color: "var(--text-tertiary)" },
]);

/** The smallest edit that turns `before` into `after`: what differs between their common start and end. */
function difference(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null;
  let start = 0;
  const limit = Math.min(before.length, after.length);
  while (start < limit && before.charCodeAt(start) === after.charCodeAt(start)) start++;
  let end = 0;
  while (end < limit - start && before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)) end++;
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}

class ScoreEditor {
  private sheet: HTMLElement | null = null;
  private code: EditorView | null = null;
  private status: HTMLButtonElement | null = null;
  private foot: HTMLElement | null = null;
  /** Whether the sheet stands over its example (no room under it), and how tall it was last set. */
  private over = false;
  /** Just opened and not placed yet: any measure that comes first is the opening one. */
  private fresh = false;
  private height = 0;
  private open: number | null = null;
  private example: HTMLElement | null = null;
  private asked = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private place: { line: number; column: number } | null = null;
  /** Whether putting the sheet away returns the caret to the page: not when a press elsewhere did it, which places its own. */
  private returns = true;
  private readonly scrolled = () => this.measure();
  private readonly pressed = (event: PointerEvent) => {
    const target = event.target as Node | null;
    if (this.open === null || !target || this.sheet?.contains(target) || this.example?.contains(target)) return;
    this.returns = false;
    this.view.dispatch({ effects: editScore.of(null) });
  };

  constructor(
    private readonly view: EditorView, private readonly host: LatexVisualHost,
    private readonly drawn: (state: EditorState) => readonly Construct[] | undefined,
  ) {
    view.scrollDOM.addEventListener("scroll", this.scrolled, { passive: true });
    view.dom.ownerDocument.addEventListener("pointerdown", this.pressed, true);
  }

  update(update: ViewUpdate) {
    // Back from the project's settings, or from installing LilyPond: examples left waiting ask again,
    // and so they do as the writing goes on (the settings can change with the page in front).
    if (update.focusChanged && update.view.hasFocus) retryWaitingScores();
    else if (update.selectionSet || update.docChanged) retryWaitingScores(true);
    const editing = update.state.field(scoreEditing);
    const before = update.startState.field(scoreEditing, false) ?? null;
    const moved = before === null ? null : update.changes.mapPos(before, 1);
    if (editing === null) {
      if (this.open !== null) this.close();
      return;
    }
    if (this.open === null || moved !== editing) {
      if (this.open !== null) this.close();
      this.show(editing);
      return;
    }
    this.open = editing;
    if (update.docChanged) this.follow();
    if (update.docChanged || update.geometryChanged || update.viewportChanged) this.measure();
  }

  destroy() {
    this.view.scrollDOM.removeEventListener("scroll", this.scrolled);
    this.view.dom.ownerDocument.removeEventListener("pointerdown", this.pressed, true);
    this.returns = false;
    this.close();
  }

  private show(position: number) {
    const score = scoreAt(this.view.state, position);
    if (!score) return;
    this.open = position;
    const sheet = element("div", "lx-score-editor");
    sheet.classList.toggle("is-inline", score.inline);
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", i18n._(msg`LilyPond code of this music example`));
    const { text } = scoreCode(this.view.state.sliceDoc(score.body.from, score.body.to), score.inline);
    const code = new EditorView({
      parent: sheet,
      state: EditorState.create({
        doc: text,
        extensions: [
          lilypond(),
          syntaxHighlighting(quietCode),
          markedLine,
          EditorView.lineWrapping,
          EditorState.tabSize.of(2),
          placeholder(i18n._(msg`Write the music here, in LilyPond`)),
          EditorView.contentAttributes.of({
            spellcheck: "false", autocorrect: "off", autocapitalize: "off",
            "aria-label": i18n._(msg`LilyPond code`),
          }),
          Prec.highest(keymap.of([
            { key: "Escape", run: () => this.leave() },
            { key: "Mod-Enter", run: () => this.leave() },
            // The paper's own history: an example's edits are undone with the rest of the writing.
            { key: "Mod-z", run: () => undo(this.view), preventDefault: true },
            { key: "Mod-Shift-z", run: () => redo(this.view), preventDefault: true },
            { key: "Mod-y", run: () => redo(this.view), preventDefault: true },
            { key: "Tab", run: insertTab },
            { key: "Shift-Tab", run: indentLess },
          ])),
          keymap.of(defaultKeymap),
          EditorView.updateListener.of((inner) => {
            if (inner.docChanged && !inner.transactions.some((transaction) => transaction.annotation(fromDocument))) this.write(inner.state.doc.toString());
            // A line more or less: the sheet is set again once the code has been measured.
            if (inner.heightChanged) this.measure();
          }),
        ],
      }),
    });
    const foot = element("div", "lx-score-editor-foot");
    const status = element("button", "lx-score-editor-status");
    status.type = "button";
    status.setAttribute("aria-live", "polite");
    // The line LilyPond named: a click on what it said puts the caret there.
    status.addEventListener("click", () => this.goToComplaint());
    // The key's own name, the same on every keyboard.
    const hint = element("span", "lx-score-editor-hint", "esc");
    hint.setAttribute("aria-hidden", "true");
    foot.append(status, hint);
    sheet.append(foot);
    // On the window, not in the editor: the page's own rules (its measure, its margins, its quiet ink) are for the page.
    const page = getComputedStyle(this.view.contentDOM);
    if (this.view.dom.classList.contains("lx-writing")) {
      sheet.style.setProperty("--lx-score-editor-font", page.fontFamily);
      sheet.style.setProperty("--lx-score-editor-size", `calc(${page.fontSize} * 0.9)`);
    }
    this.view.dom.ownerDocument.body.append(sheet);
    this.sheet = sheet;
    this.code = code;
    this.status = status;
    this.foot = foot;
    this.height = 0;
    this.asked = "";
    this.fresh = true;
    // As wide as it will be before it is measured: how tall the code stands depends on where its lines turn.
    const drawn = this.drawnExample();
    if (drawn) this.across(this.sides(drawn.getBoundingClientRect()));
    this.listen(0);
    this.measure();
    code.focus();
  }

  private close() {
    clearTimeout(this.timer);
    this.example?.classList.remove("is-editing");
    this.example = null;
    const focused = Boolean(this.sheet?.contains(this.view.dom.ownerDocument.activeElement));
    this.code?.destroy();
    this.sheet?.remove();
    this.sheet = this.code = this.status = this.foot = null;
    this.open = null;
    const returns = this.returns;
    this.returns = true;
    // The page's caret never left the sentence it was in: the writing goes on from there.
    if (focused && returns) this.view.focus();
  }

  /** Close from inside a measure, where the editor takes no transaction. */
  private putAway() {
    queueMicrotask(() => {
      if (this.open !== null) this.view.dispatch({ effects: editScore.of(null) });
    });
  }

  private leave(): boolean {
    this.view.dispatch({ effects: editScore.of(null) });
    return true;
  }

  /** The sheet's text into the paper: only what changed, so the document's history holds the typing itself. */
  private write(text: string) {
    const score = this.open === null ? null : scoreAt(this.view.state, this.open);
    if (!score) return;
    const body = this.view.state.sliceDoc(score.body.from, score.body.to);
    const { lead, trail } = scoreCode(body, score.inline);
    const change = difference(body, `${lead}${text}${trail}`);
    if (!change) return;
    this.view.dispatch({
      // No user event: the document's completions and closing brackets are for typing at its own caret.
      changes: { from: score.body.from + change.from, to: score.body.from + change.to, insert: change.insert },
    });
  }

  /** The paper's text into the sheet, when it changed otherwise than by typing here (an undo), and the status after either. */
  private follow() {
    const score = this.open === null ? null : scoreAt(this.view.state, this.open);
    if (!score || !this.code) return;
    const { text } = scoreCode(this.view.state.sliceDoc(score.body.from, score.body.to), score.inline);
    const change = difference(this.code.state.doc.toString(), text);
    if (change) this.code.dispatch({ changes: change, annotations: fromDocument.of(true) });
    this.listen(ENGRAVE_AFTER + 40);
  }

  /** Say what LilyPond makes of the code as it stands, once it has been asked. */
  private listen(wait: number) {
    clearTimeout(this.timer);
    const score = this.open === null ? null : scoreAt(this.view.state, this.open);
    if (!score) return;
    const { file, snippet } = scoreFileOf(this.view.state, score);
    this.asked = file.source;
    const say = (picture: ScorePicture) => {
      if (this.asked !== file.source || !this.status || !this.code) return;
      const lead = leadLines(snippet.body);
      const place = picture.status === "failed" ? bodyPlace(file, snippet.body, picture.line, picture.column) : null;
      this.place = place && place.line >= lead ? { line: place.line - lead + 1, column: place.column } : null;
      this.status.textContent = scoreComplaint(picture, file, snippet.body, lead);
      this.status.classList.toggle("is-complaint", picture.status === "failed");
      this.status.classList.toggle("has-place", this.place !== null);
      this.status.disabled = this.place === null;
      this.code.dispatch({ effects: markLine.of(this.place?.line ?? null) });
      this.measure();
    };
    const ready = engravedScore(file.source);
    if (ready) return say(ready);
    const engrave = this.host.engraveScore;
    if (!engrave) return say({ status: "missing" });
    this.timer = setTimeout(() => void engraveScore(engrave, file.source).then(say), wait);
  }

  private goToComplaint() {
    const { code, place } = this;
    if (!code || !place || place.line > code.state.doc.lines) return;
    const line = code.state.doc.line(place.line);
    code.dispatch({ selection: { anchor: Math.min(line.to, line.from + place.column) }, scrollIntoView: true });
    code.focus();
  }

  /** The example's own element on the page, found by where its source starts. */
  private drawnExample(): HTMLElement | null {
    for (const dom of this.view.contentDOM.querySelectorAll<HTMLElement>(".lx-tex-score")) {
      if (this.view.posAtDOM(dom) + Number(dom.dataset.offset ?? 0) === this.open) return dom;
    }
    return null;
  }

  /** Where the sheet's sides fall: its code starts where the page's lines start, and it never passes the editor's sides. */
  private sides(at: DOMRect) {
    const box = this.view.scrollDOM.getBoundingClientRect();
    const line = this.view.contentDOM.querySelector(".cm-line");
    const column = line?.getBoundingClientRect() ?? at;
    // How far the sheet's text stands in from its edge, less how far the page's stands in from its line's.
    const inset = (this.code ? parseFloat(getComputedStyle(this.code.scrollDOM).paddingLeft) || 0 : 0)
      - (line ? parseFloat(getComputedStyle(line).paddingLeft) || 0 : 0);
    const left = Math.max(box.left + EDGE, Math.min(column.left, at.left) - inset);
    return { left, right: Math.min(box.right - EDGE, Math.max(column.right, at.right) + inset) };
  }

  private across({ left, right }: { left: number; right: number }) {
    if (!this.sheet || right <= left) return;
    this.sheet.style.left = `${Math.round(left)}px`;
    this.sheet.style.width = `${Math.round(right - left)}px`;
  }

  /** Set the sheet under its example; on opening, bring enough of the page up for the code to show. */
  private measure() {
    if (this.open === null) return;
    this.view.requestMeasure({
      key: this,
      read: () => {
        const example = this.drawnExample();
        // An example in a float keeps its caption in sight: the sheet stands under the float's last line.
        const { state } = this.view;
        const float = this.drawn(state)?.find((construct) => construct.kind === "block" && construct.from <= this.open! && construct.to > this.open!);
        const at = example?.getBoundingClientRect() ?? null;
        const scroller = this.code ? getComputedStyle(this.code.scrollDOM) : null;
        const margins = scroller ? (parseFloat(scroller.paddingTop) || 0) + (parseFloat(scroller.paddingBottom) || 0) : 0;
        return {
          example,
          under: float ? this.view.documentTop + this.view.lineBlockAt(Math.min(float.to, state.doc.length)).bottom : 0,
          box: this.view.scrollDOM.getBoundingClientRect(),
          at,
          sides: at && this.sides(at),
          // The sheet with all its code showing.
          whole: Math.min(MOST_HEIGHT, Math.ceil((this.code?.contentDOM.offsetHeight ?? 0) + margins + (this.foot?.offsetHeight ?? 0))),
        };
      },
      write: ({ example, under, box, at, sides, whole }) => {
        const { sheet } = this;
        // Before the editor is laid out there is nothing to stand under, and nothing to have scrolled away.
        if (!sheet || !box.height) return;
        const opening = this.fresh;
        this.fresh = false;
        if (example !== this.example) {
          this.example?.classList.remove("is-editing");
          example?.classList.add("is-editing");
          this.example = example;
        }
        // Scrolled out of what the editor draws: nothing to stand under.
        if (!example || !at || !sides) return this.putAway();
        let above = at.top;
        let below = Math.max(at.bottom, under);
        if (opening) {
          // Bring up enough of the page for the code to show under the example, as far as the page scrolls.
          const hidden = below + GAP + whole + EDGE - box.bottom;
          const reach = Math.max(0, above - box.top - EDGE);
          if (hidden > 0 && reach > 0) {
            const before = this.view.scrollDOM.scrollTop;
            this.view.scrollDOM.scrollTop = before + Math.ceil(Math.min(hidden, reach));
            const moved = this.view.scrollDOM.scrollTop - before;
            above -= moved;
            below -= moved;
          }
          // Where the page ends there may be no room left under the example: the sheet then stands over it, the music still in sight.
          const beneath = box.bottom - EDGE - below - GAP;
          // (A pixel short is the scroll's rounding, not a lack of room.)
          this.over = beneath + 1 < whole && above - box.top > box.bottom - below;
        } else if (below < box.top || above > box.bottom) {
          return this.putAway();
        }
        const room = Math.round(this.over ? above - GAP - box.top - EDGE : box.bottom - EDGE - below - GAP);
        if (!opening && room < LEAST_HEIGHT / 2) return this.putAway();
        const height = Math.min(whole, Math.max(LEAST_HEIGHT, room));
        this.across(sides);
        sheet.style.top = `${Math.round(this.over ? above - GAP - height : below + GAP)}px`;
        sheet.style.setProperty("--lx-score-editor-room", `${height}px`);
        sheet.classList.add("is-placed");
        // A sheet that had to be shorter keeps the line being typed in sight.
        if (height !== this.height && this.code) this.code.dispatch({ effects: EditorView.scrollIntoView(this.code.state.selection.main.head, { y: "nearest" }) });
        this.height = height;
      },
    });
  }
}

/** Whether the caret is on the line next to `score`, where ⌘↩ opens it. */
function beside(state: EditorState, score: Score): boolean {
  const head = state.selection.main.head;
  const from = state.doc.lineAt(score.from).from;
  const to = state.doc.lineAt(score.to).to;
  return head >= Math.max(0, from - 1) && head <= Math.min(state.doc.length, to + 1);
}

/** The sheet an example's code opens in; `drawn` reads the examples Visual mode has scanned. */
export function visualScoreEditor(host: LatexVisualHost, drawn: (state: EditorState) => readonly Construct[] | undefined): Extension {
  return [
    scoreEditing,
    ViewPlugin.define((view) => new ScoreEditor(view, host, drawn)),
    Prec.high(keymap.of([{
      key: "Mod-Enter",
      run(view) {
        if (!view.state.selection.main.empty) return false;
        const score = drawn(view.state)?.find((construct) => construct.kind === "score" && beside(view.state, construct));
        if (!score) return false;
        view.dispatch({ effects: editScore.of(score.from) });
        return true;
      },
    }])),
  ];
}
