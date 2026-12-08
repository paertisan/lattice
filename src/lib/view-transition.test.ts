import { afterEach, describe, expect, it, vi } from "vitest";
import { inViewTransition, viewTransition } from "./view-transition";

type Callback = () => void | Promise<void>;

/** A browser's `startViewTransition`, as far as the helper leans on it: the update runs when `flush` says the old picture is taken. */
function stubTransitions() {
  const pending: { run: () => Promise<void>; finish: () => void }[] = [];
  const start = vi.fn((callback: Callback) => {
    let done!: () => void;
    let failed!: (reason: unknown) => void;
    let finish!: () => void;
    const updateCallbackDone = new Promise<void>((resolve, reject) => {
      done = resolve;
      failed = reject;
    });
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    pending.push({ run: () => Promise.resolve().then(callback).then(done, failed).then(() => undefined), finish });
    return { updateCallbackDone, ready: updateCallbackDone, finished, skipTransition: () => {} };
  });
  Object.defineProperty(document, "startViewTransition", { value: start, configurable: true });
  return { start, flush: () => Promise.all(pending.splice(0).map((transition) => transition.run().then(transition.finish))) };
}

afterEach(() => {
  Reflect.deleteProperty(document, "startViewTransition");
  delete document.documentElement.dataset.viewTransition;
  vi.unstubAllGlobals();
});

describe("viewTransition", () => {
  it("runs the update at once where the browser has no view transitions", () => {
    const update = vi.fn();
    void viewTransition(update, "layout");
    expect(update).toHaveBeenCalledOnce();
    expect(document.documentElement.dataset.viewTransition).toBeUndefined();
    expect(inViewTransition()).toBe(false);
  });

  it("runs the update at once under reduced motion", () => {
    const { start } = stubTransitions();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") }));
    const update = vi.fn();
    void viewTransition(update);
    expect(update).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
  });

  it("puts the updates asked for before the picture is taken into one transition, named for the largest", async () => {
    const { start, flush } = stubTransitions();
    const order: string[] = [];
    void viewTransition(() => void order.push("view"), "view");
    void viewTransition(() => void order.push("layout"), "layout");
    // Nothing has run: the browser takes the old picture first.
    expect(order).toEqual([]);
    expect(start).toHaveBeenCalledOnce();
    expect(document.documentElement.dataset.viewTransition).toBe("layout");
    await flush();
    expect(order).toEqual(["view", "layout"]);
    // The name goes when the transition has finished.
    await Promise.resolve();
    expect(document.documentElement.dataset.viewTransition).toBeUndefined();
  });

  it("makes a change asked for during an update part of that update", async () => {
    const { start, flush } = stubTransitions();
    const order: string[] = [];
    let during = false;
    void viewTransition(() => {
      during = inViewTransition();
      // What focus mode does to writing mode: one switch throws another.
      void viewTransition(() => void order.push("inner"), "view");
      order.push("outer");
      // And what the Visual switch does: its change is asked for a microtask later.
      queueMicrotask(() => void viewTransition(() => void order.push("microtask")));
    }, "layout");
    await flush();
    expect(during).toBe(true);
    expect(order).toEqual(["inner", "outer", "microtask"]);
    expect(start).toHaveBeenCalledOnce();
    expect(inViewTransition()).toBe(false);
  });

  it("resolves once the update has run, so a caller can go on from the new state", async () => {
    const { flush } = stubTransitions();
    let ran = false;
    const done = viewTransition(() => {
      ran = true;
    }, "layout");
    expect(ran).toBe(false);
    await flush();
    await done;
    expect(ran).toBe(true);
  });
});
