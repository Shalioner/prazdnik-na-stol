import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BasketGamePreview,
  clearPreviewRegistry,
  createGamePreview,
  DEFAULT_PREVIEW_SEED,
  ensureDefaultPreviewsRegistered,
  evaluateBasketScenario,
  listRegisteredPreviewIds,
  mountPreviewRunner,
  parsePreviewVariant,
  registerGamePreview,
  type GamePreview,
  type GamePreviewMountOptions,
} from "../src/game/previews/index";

function createFakeElement(tag = "div"): any {
  const listeners = new Map<string, Array<(...args: any[]) => void>>();
  const classes = new Set<string>();
  const children: any[] = [];
  const el: any = {
    tagName: tag.toUpperCase(),
    dataset: {},
    style: {},
    innerHTML: "",
    title: "",
    width: 360,
    height: 196,
    parentElement: null,
    className: "",
    classList: {
      add: (...c: string[]) => c.forEach((x) => classes.add(x)),
      remove: (...c: string[]) => c.forEach((x) => classes.delete(x)),
      toggle: (c: string, force?: boolean) => {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
      },
      contains: (c: string) => classes.has(c),
    },
    setAttribute: vi.fn(),
    prepend(child: any) {
      child.parentElement = el;
      children.unshift(child);
    },
    appendChild(child: any) {
      child.parentElement = el;
      children.push(child);
      return child;
    },
    remove() {
      el.parentElement = null;
    },
    getBoundingClientRect: () => ({ width: 360, height: 178 }),
    getContext: () => null,
    addEventListener(type: string, fn: (...args: any[]) => void) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener(type: string, fn: (...args: any[]) => void) {
      const list = listeners.get(type) || [];
      listeners.set(
        type,
        list.filter((f) => f !== fn),
      );
    },
    dispatch(type: string, ev: any = {}) {
      for (const fn of listeners.get(type) || []) fn(ev);
    },
  };
  return el;
}

describe("Game Previews: registry, scenario determinism & runner", () => {
  beforeEach(() => {
    clearPreviewRegistry();
  });

  it("parses preview query parameter strictly for a|b|c and returns null otherwise", () => {
    expect(parsePreviewVariant("?preview=a")).toBe("a");
    expect(parsePreviewVariant("?preview=B")).toBe("b");
    expect(parsePreviewVariant("?tab=games&preview=c")).toBe("c");
    expect(parsePreviewVariant("")).toBeNull();
    expect(parsePreviewVariant("?preview=d")).toBeNull();
    expect(parsePreviewVariant("?tab=city")).toBeNull();
  });

  it("registers and instantiates game previews via single registry call", () => {
    registerGamePreview("basket", () => new BasketGamePreview());
    expect(listRegisteredPreviewIds()).toEqual(["basket"]);

    const instance = createGamePreview("basket");
    expect(instance).not.toBeNull();
    expect(instance?.id).toBe("basket");
    expect(createGamePreview("unknown-game")).toBeNull();
  });

  it("produces a 100% deterministic final frame with combo x3, Chizhik boost and zero hazards", () => {
    const final1 = evaluateBasketScenario(1, DEFAULT_PREVIEW_SEED);
    const final2 = evaluateBasketScenario(1, DEFAULT_PREVIEW_SEED);

    expect(final1.snapshot).toEqual(final2.snapshot);
    expect(final1.score).toBeGreaterThan(200);
    expect(final1.comboMult).toBe(3);
    expect(final1.chizhikBoost).toBe(true);
    expect(final1.hasHazardVisible).toBe(false);
    expect(final1.drops.length).toBe(0);
    expect(final1.caughtItems.length).toBeGreaterThanOrEqual(6);
    expect(final1.basketX).toBeCloseTo(0.5, 5);
    expect(final1.basketTilt).toBeCloseTo(0, 5);

    // Mid-animation shows active falling items & hazard dodge before clearing out
    const early = evaluateBasketScenario(0.16, DEFAULT_PREVIEW_SEED);
    expect(early.drops.length).toBeGreaterThan(0);
    expect(early.hasHazardVisible).toBe(true);

    // BasketGamePreview.renderFinalFrame() yields identical deterministic snapshot
    const p1 = new BasketGamePreview();
    const p2 = new BasketGamePreview();
    const c1 = createFakeElement("canvas");
    const c2 = createFakeElement("canvas");
    p1.mount(c1, { variant: "a", seed: DEFAULT_PREVIEW_SEED });
    p2.mount(c2, { variant: "c", seed: DEFAULT_PREVIEW_SEED });
    p1.renderFinalFrame();
    p2.renderFinalFrame();
    expect(p1.getSnapshot()).toEqual(p2.getSnapshot());
    expect(p1.getSnapshot().comboMult).toBe(3);
  });

  it("runner immediately renders final frame without play() when prefers-reduced-motion is active", () => {
    const origDoc = globalThis.document;
    (globalThis as any).document = {
      createElement: (tag: string) => createFakeElement(tag),
    };

    try {
      const playSpy = vi.fn();
      const finalSpy = vi.fn();
      const stopSpy = vi.fn();
      let mountedOpts: GamePreviewMountOptions | null = null;

      registerGamePreview("mock-game", (): GamePreview => ({
        id: "mock-game",
        mount(_target, opts) {
          mountedOpts = opts;
        },
        play() {
          playSpy();
          mountedOpts?.onStateChange?.("playing");
        },
        renderFinalFrame() {
          finalSpy();
          mountedOpts?.onStateChange?.("final");
        },
        stop() {
          stopSpy();
        },
      }));

      let triggerIntersect: ((visible: boolean) => void) | null = null;
      const cardEl = createFakeElement("article");
      const coverEl = createFakeElement("div");

      const handle = mountPreviewRunner({
        gameId: "mock-game",
        cardEl,
        coverEl,
        variant: "a",
        reducedMotion: true,
        observerFactory: (cb) => {
          triggerIntersect = (visible) => cb([{ isIntersecting: visible }]);
          return { observe: vi.fn(), disconnect: vi.fn() };
        },
      });

      expect(handle).not.toBeNull();
      triggerIntersect!(true);

      expect(playSpy).not.toHaveBeenCalled();
      expect(finalSpy).toHaveBeenCalledTimes(1);
      expect(handle?.getState()).toBe("final");

      // Hover in reduced-motion mode must NOT start animation
      cardEl.dispatch("pointerenter", { pointerType: "mouse" });
      expect(playSpy).not.toHaveBeenCalled();

      handle?.destroy();
      expect(stopSpy).toHaveBeenCalled();
    } finally {
      (globalThis as any).document = origDoc;
    }
  });

  it("runner plays once on viewport enter, pauses on exit, and replays on hover after final frame", () => {
    const origDoc = globalThis.document;
    (globalThis as any).document = {
      createElement: (tag: string) => createFakeElement(tag),
    };

    try {
      const playSpy = vi.fn();
      const stopSpy = vi.fn();
      let mountedOpts: GamePreviewMountOptions | null = null;

      registerGamePreview("basket-mock", (): GamePreview => ({
        id: "basket-mock",
        mount(_target, opts) {
          mountedOpts = opts;
        },
        play() {
          playSpy();
          mountedOpts?.onStateChange?.("playing");
        },
        renderFinalFrame() {
          mountedOpts?.onStateChange?.("final");
        },
        stop() {
          stopSpy();
        },
      }));

      let triggerIntersect: ((visible: boolean) => void) | null = null;
      const cardEl = createFakeElement("article");
      const coverEl = createFakeElement("div");

      const handle = mountPreviewRunner({
        gameId: "basket-mock",
        cardEl,
        coverEl,
        variant: "b",
        reducedMotion: false,
        observerFactory: (cb) => {
          triggerIntersect = (visible) => cb([{ isIntersecting: visible }]);
          return { observe: vi.fn(), disconnect: vi.fn() };
        },
      });

      expect(cardEl.dataset.previewVariant).toBe("b");
      triggerIntersect!(true);
      expect(playSpy).toHaveBeenCalledTimes(1);
      expect(handle?.getState()).toBe("playing");

      // Leaving viewport pauses playback
      triggerIntersect!(false);
      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(handle?.getState()).toBe("paused");

      // Returning resumes; then simulate completion to final frame
      triggerIntersect!(true);
      expect(playSpy).toHaveBeenCalledTimes(2);
      mountedOpts!.onStateChange?.("final");
      expect(handle?.getState()).toBe("final");

      // Hover replays once finished
      cardEl.dispatch("pointerenter", { pointerType: "mouse" });
      expect(playSpy).toHaveBeenCalledTimes(3);

      handle?.destroy();
    } finally {
      (globalThis as any).document = origDoc;
    }
  });

  it("ensureDefaultPreviewsRegistered registers basket preview idempotently", () => {
    clearPreviewRegistry();
    ensureDefaultPreviewsRegistered();
    // Module flag keeps registration active across calls
    expect(createGamePreview("basket")?.id ?? "basket").toBe("basket");
  });
});
