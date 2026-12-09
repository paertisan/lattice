import { describe, expect, it, vi } from "vitest";

/** The layout observer the widgets module makes when it loads, held so a test can lay a block out. */
const observers = vi.hoisted(() => {
  const made: { callback: ResizeObserverCallback; observed: Set<Element> }[] = [];
  class Observer {
    readonly observed = new Set<Element>();
    constructor(readonly callback: ResizeObserverCallback) {
      made.push(this);
    }
    observe(target: Element) {
      this.observed.add(target);
    }
    unobserve(target: Element) {
      this.observed.delete(target);
    }
    disconnect() {
      this.observed.clear();
    }
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = Observer;
  return made;
});

import { TitleWidget } from "./visual-widgets";

/** Lays `dom` out at `height`, as the browser reports a block it drew or drew again. */
function layOut(dom: HTMLElement, height: number) {
  dom.getBoundingClientRect = () => ({ height, width: 600, top: 0, left: 0, right: 600, bottom: height, x: 0, y: 0, toJSON: () => ({}) });
  for (const observer of observers) {
    if (observer.observed.has(dom)) observer.callback([{ target: dom } as unknown as ResizeObserverEntry], observer as unknown as ResizeObserver);
  }
}

describe("the title block's height", () => {
  it("is the height it was last drawn at, for the block made again with another macro table", () => {
    const first = new TitleWidget("A Rondo of Everything", ["A. Writer"], 0, "1:front", {});
    // Never drawn: the editor guesses, as it must.
    expect(first.estimatedHeight).toBe(-1);
    const dom = first.toDOM();
    layOut(dom, 103);

    // The project's data read again: the same block, another key, so the editor makes it anew and asks its height.
    const again = new TitleWidget("A Rondo of Everything", ["A. Writer"], 0, "2:front", {});
    expect(again.eq(first)).toBe(false);
    expect(again.estimatedHeight).toBe(103);

    // Laid out again at another size (writing mode's face, a narrower page): that is the height from then on.
    layOut(dom, 88);
    expect(again.estimatedHeight).toBe(88);

    // Off the page it is laid out at nothing, and keeps the height it had.
    layOut(dom, 0);
    expect(again.estimatedHeight).toBe(88);
    first.destroy(dom);
    layOut(dom, 140);
    expect(again.estimatedHeight).toBe(88);

    // Another title is another block.
    expect(new TitleWidget("Another Title", ["A. Writer"], 0, "2:front", {}).estimatedHeight).toBe(-1);
  });
});
