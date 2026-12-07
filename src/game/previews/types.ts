export type PreviewVariant = "a" | "b" | "c";

export type PreviewPlaybackState = "idle" | "playing" | "paused" | "final";

export interface GamePreviewMountOptions {
  variant: PreviewVariant;
  durationMs?: number;
  seed?: number;
  reducedMotion?: boolean;
  onStateChange?: (state: PreviewPlaybackState) => void;
}

export interface GamePreviewSnapshot {
  t: number;
  score: number;
  combo: number;
  comboMult: number;
  chizhikBoost: boolean;
  magnetActive: boolean;
  caughtCount: number;
  caughtSprites: string[];
  basketX: number;
  basketTilt: number;
  hasHazardVisible: boolean;
}

export interface GamePreview {
  readonly id: string;
  mount(target: HTMLCanvasElement | HTMLElement, opts: GamePreviewMountOptions): void;
  play(): void;
  renderFinalFrame(): void;
  stop(): void;
  seek?(progress: number): GamePreviewSnapshot;
  getSnapshot?(): GamePreviewSnapshot;
}

export type GamePreviewFactory = () => GamePreview;

export function parsePreviewVariant(search: string): PreviewVariant | null {
  const raw = new URLSearchParams(search).get("preview");
  if (!raw) return null;
  const norm = raw.trim().toLowerCase();
  if (norm === "a" || norm === "b" || norm === "c") return norm;
  return null;
}
