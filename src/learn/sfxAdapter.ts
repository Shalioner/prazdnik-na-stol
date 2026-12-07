import {
  isSoundOn as coreIsSoundOn,
  playSfx as corePlaySfx,
  setSoundOn as coreSetSoundOn,
  SOUND_CHANGE_EVENT,
  type SfxName,
} from "../core/sound";

export type { SfxName };

export function isSoundOn(): boolean {
  try {
    return coreIsSoundOn();
  } catch {
    return true;
  }
}

export function setSoundOn(enabled: boolean): void {
  try {
    coreSetSoundOn(enabled);
  } catch {
    // ignore in restricted environments
  }
}

export function playSfx(name: SfxName): void {
  try {
    corePlaySfx(name);
  } catch {
    // ignore audio failures silently
  }
}

export function onSoundChange(listener: (enabled: boolean) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<{ enabled?: boolean }>;
    listener(Boolean(custom.detail?.enabled ?? isSoundOn()));
  };
  window.addEventListener(SOUND_CHANGE_EVENT, handler);
  return () => window.removeEventListener(SOUND_CHANGE_EVENT, handler);
}
