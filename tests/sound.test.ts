import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isSoundOn,
  playSfx,
  setSoundOn,
  SOUND_CHANGE_EVENT,
  SOUND_STORAGE_KEY,
} from "../src/core/sound";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

describe("Единый модуль звука src/core/sound.ts", () => {
  const origStorage = globalThis.localStorage;
  const origWindow = globalThis.window;

  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: origStorage,
      configurable: true,
    });
    if (origWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      Object.defineProperty(globalThis, "window", {
        value: origWindow,
        configurable: true,
      });
    }
  });

  it("по умолчанию включён (ключ отсутствует) и корректно переключается", () => {
    expect(isSoundOn()).toBe(true);

    setSoundOn(false);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe("0");
    expect(isSoundOn()).toBe(false);

    setSoundOn(true);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe("1");
    expect(isSoundOn()).toBe(true);
  });

  it("отправляет window CustomEvent x5:sound-change с detail { enabled }", () => {
    const dispatched: CustomEvent[] = [];
    const dispatchEvent = vi.fn((ev: Event) => {
      dispatched.push(ev as CustomEvent);
      return true;
    });
    Object.defineProperty(globalThis, "window", {
      value: { dispatchEvent },
      configurable: true,
    });

    setSoundOn(false);
    setSoundOn(true);

    expect(dispatchEvent).toHaveBeenCalledTimes(2);
    expect(dispatched[0].type).toBe(SOUND_CHANGE_EVENT);
    expect(dispatched[0].detail).toEqual({ enabled: false });
    expect(dispatched[1].type).toBe(SOUND_CHANGE_EVENT);
    expect(dispatched[1].detail).toEqual({ enabled: true });
  });

  it("playSfx безопасно отрабатывает при выключенном звуке и без AudioContext", () => {
    setSoundOn(false);
    expect(() => playSfx("jump")).not.toThrow();
    expect(() => playSfx("wash")).not.toThrow();
    expect(() => playSfx("shower")).not.toThrow();
    expect(() => playSfx("teeth")).not.toThrow();

    setSoundOn(true);
    expect(() => playSfx("success")).not.toThrow();
    expect(() => playSfx("error")).not.toThrow();
    expect(() => playSfx("click")).not.toThrow();
    expect(() => playSfx("unlock")).not.toThrow();
  });
});
