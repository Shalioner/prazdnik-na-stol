/**
 * Unified Web Audio SFX & global sound toggle for X5 project.
 * Shared contract across all pages (including Agent A's learning game):
 * - localStorage key: "x5.sound.enabled" ("1" enabled / "0" disabled, default "1")
 * - window CustomEvent: "x5:sound-change" with detail { enabled: boolean }
 * - Short (<= 0.6s), gentle (gain <= 0.15) Web Audio synthesis, zero external audio files.
 * - AudioContext is created/resumed strictly after a user gesture (autoplay policy safe).
 */

export type SfxName =
  | "jump"
  | "wash"
  | "shower"
  | "teeth"
  | "success"
  | "error"
  | "click"
  | "unlock";

export const SOUND_STORAGE_KEY = "x5.sound.enabled";
export const SOUND_CHANGE_EVENT = "x5:sound-change";

const MAX_GAIN = 0.14;

let audioCtx: AudioContext | null = null;
let hasUserGesture = false;
let gestureListenersBound = false;

function safeGetStorage(key: string): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function isSoundOn(): boolean {
  const raw = safeGetStorage(SOUND_STORAGE_KEY);
  if (raw === "0" || raw === "false") return false;
  return true;
}

export function setSoundOn(on: boolean): void {
  const enabled = Boolean(on);
  safeSetStorage(SOUND_STORAGE_KEY, enabled ? "1" : "0");
  if (!enabled && audioCtx && audioCtx.state === "running") {
    void audioCtx.suspend().catch(() => {});
  }
  if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent(SOUND_CHANGE_EVENT, { detail: { enabled } }));
  }
}

function bindGestureUnlock(): void {
  if (gestureListenersBound || typeof window === "undefined") return;
  gestureListenersBound = true;
  const onGesture = () => {
    hasUserGesture = true;
    if (audioCtx && audioCtx.state === "suspended" && isSoundOn()) {
      void audioCtx.resume().catch(() => {});
    }
  };
  window.addEventListener("pointerdown", onGesture, { passive: true, capture: true });
  window.addEventListener("keydown", onGesture, { passive: true, capture: true });
  window.addEventListener("touchstart", onGesture, { passive: true, capture: true });
}

bindGestureUnlock();

function ensureAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const userActivationActive = Boolean(
    (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean; isActive?: boolean } })
      ?.userActivation?.hasBeenActive ||
      (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean; isActive?: boolean } })
        ?.userActivation?.isActive,
  );
  if (!hasUserGesture && !userActivationActive) return null;

  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  opts: {
    type?: OscillatorType;
    startFreq: number;
    endFreq?: number;
    delay?: number;
    duration: number;
    gain: number;
  },
): void {
  const now = ctx.currentTime + (opts.delay ?? 0);
  const dur = Math.min(0.6, Math.max(0.03, opts.duration));
  const peak = Math.min(MAX_GAIN, Math.max(0.002, opts.gain));

  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.startFreq, now);
  if (opts.endFreq !== undefined && opts.endFreq !== opts.startFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + dur);
  }

  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(peak, now + Math.min(0.02, dur * 0.25));
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

function playFilteredNoise(
  ctx: AudioContext,
  opts: {
    delay?: number;
    duration: number;
    gain: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
  },
): void {
  const now = ctx.currentTime + (opts.delay ?? 0);
  const dur = Math.min(0.6, Math.max(0.04, opts.duration));
  const peak = Math.min(MAX_GAIN, Math.max(0.002, opts.gain));

  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(opts.freqStart, now);
  if (opts.freqEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), now + dur);
  }
  filter.Q.value = opts.q ?? 1.2;

  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(peak, now + Math.min(0.03, dur * 0.2));
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  src.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(ctx.destination);
  src.start(now);
  src.stop(now + dur + 0.02);
}

export function playSfx(name: SfxName): void {
  if (!isSoundOn()) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  switch (name) {
    case "jump":
      // Cheerful upward spring chirp + bright sparkle
      playTone(ctx, { type: "sine", startFreq: 320, endFreq: 760, duration: 0.16, gain: 0.12 });
      playTone(ctx, { type: "triangle", startFreq: 660, endFreq: 990, delay: 0.09, duration: 0.15, gain: 0.09 });
      break;
    case "wash":
      // Gentle water splash + soft bubble drops
      playFilteredNoise(ctx, { filterType: "bandpass", freqStart: 950, freqEnd: 520, q: 1.8, duration: 0.26, gain: 0.08 });
      playTone(ctx, { type: "sine", startFreq: 420, endFreq: 690, delay: 0.08, duration: 0.11, gain: 0.07 });
      playTone(ctx, { type: "sine", startFreq: 540, endFreq: 860, delay: 0.2, duration: 0.12, gain: 0.07 });
      break;
    case "shower":
      // Soft steady tropical rain mist (<=0.55s)
      playFilteredNoise(ctx, { filterType: "bandpass", freqStart: 1850, freqEnd: 1350, q: 0.7, duration: 0.52, gain: 0.09 });
      playTone(ctx, { type: "sine", startFreq: 520, endFreq: 780, delay: 0.22, duration: 0.18, gain: 0.04 });
      break;
    case "teeth":
      // Crisp rhythmic brush strokes + minty ding
      playFilteredNoise(ctx, { filterType: "highpass", freqStart: 2400, freqEnd: 2800, q: 1.0, delay: 0.0, duration: 0.11, gain: 0.07 });
      playFilteredNoise(ctx, { filterType: "highpass", freqStart: 2500, freqEnd: 2900, q: 1.0, delay: 0.15, duration: 0.11, gain: 0.07 });
      playFilteredNoise(ctx, { filterType: "highpass", freqStart: 2600, freqEnd: 3100, q: 1.0, delay: 0.3, duration: 0.11, gain: 0.07 });
      playTone(ctx, { type: "sine", startFreq: 1046, endFreq: 1318, delay: 0.42, duration: 0.14, gain: 0.06 });
      break;
    case "success":
      // Clean major triad arpeggio (C5-E5-G5)
      playTone(ctx, { type: "triangle", startFreq: 523.25, duration: 0.12, delay: 0.0, gain: 0.11 });
      playTone(ctx, { type: "triangle", startFreq: 659.25, duration: 0.13, delay: 0.08, gain: 0.11 });
      playTone(ctx, { type: "triangle", startFreq: 783.99, duration: 0.22, delay: 0.16, gain: 0.12 });
      break;
    case "error":
      // Soft low double-buzz
      playTone(ctx, { type: "sawtooth", startFreq: 210, endFreq: 165, duration: 0.13, delay: 0.0, gain: 0.07 });
      playTone(ctx, { type: "sawtooth", startFreq: 175, endFreq: 140, duration: 0.16, delay: 0.12, gain: 0.07 });
      break;
    case "click":
      // Crisp micro-click
      playTone(ctx, { type: "sine", startFreq: 680, endFreq: 460, duration: 0.05, gain: 0.08 });
      break;
    case "unlock":
      // Bright achievement chime (C5-E5-G5-C6)
      playTone(ctx, { type: "sine", startFreq: 523.25, duration: 0.11, delay: 0.0, gain: 0.1 });
      playTone(ctx, { type: "sine", startFreq: 659.25, duration: 0.11, delay: 0.07, gain: 0.1 });
      playTone(ctx, { type: "sine", startFreq: 783.99, duration: 0.12, delay: 0.14, gain: 0.11 });
      playTone(ctx, { type: "triangle", startFreq: 1046.5, duration: 0.26, delay: 0.22, gain: 0.12 });
      break;
  }
}
