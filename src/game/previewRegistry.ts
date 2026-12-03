/* X5 · Выручаем — Extensible Isometric Live Gameplay Preview Registry
   Connects any game card preview via a single registration:
   registry.register({ id, mount, play, renderFinalFrame, stop }) */

export interface PreviewMountContext {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  getGender: () => "male" | "female";
  onComplete: () => void;
}

export interface PreviewInstance {
  resize?(width: number, height: number, dpr: number): void;
  play(): void;
  pause?(): void;
  resume?(): void;
  renderFinalFrame(): void;
  seekTo?(progress01: number): void;
  stop(): void;
  destroy?(): void;
  isPlaying?(): boolean;
}

export interface GamePreviewEntry {
  id: string;
  mount(mountCtx: PreviewMountContext): PreviewInstance;
  play(instance: PreviewInstance): void;
  renderFinalFrame(instance: PreviewInstance): void;
  stop(instance: PreviewInstance): void;
}

interface AttachedSlot {
  id: string;
  card: HTMLElement;
  cover: HTMLElement;
  canvas: HTMLCanvasElement;
  entry: GamePreviewEntry;
  instance: PreviewInstance;
  inView: boolean;
  playedInitial: boolean;
  playing: boolean;
  wasOutOfView: boolean;
  cleanup: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isTouchDevice(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(hover: none), (pointer: coarse)").matches;
}

class PreviewRegistry {
  private readonly entries = new Map<string, GamePreviewEntry>();
  private readonly slots = new Map<string, AttachedSlot>();

  register(entry: GamePreviewEntry): this {
    this.entries.set(entry.id, entry);
    return this;
  }

  get(id: string): GamePreviewEntry | undefined {
    return this.entries.get(id);
  }

  ids(): string[] {
    return [...this.entries.keys()];
  }

  attachAll(
    root: Document | HTMLElement = document,
    opts: { getGender?: () => "male" | "female" } = {},
  ): () => void {
    this.detachAll();
    const getGender = opts.getGender || (() => "male");
    const reduced = prefersReducedMotion();
    const touch = isTouchDevice();

    const cards = root.querySelectorAll<HTMLElement>(".game-card[data-play]");
    const cleanups: Array<() => void> = [];

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (observations) => {
              for (const obs of observations) {
                const id = (obs.target as HTMLElement).dataset.play || "";
                const slot = this.slots.get(id);
                if (!slot) continue;
                const visible = obs.isIntersecting && obs.intersectionRatio >= 0.12;
                slot.inView = visible;
                if (!visible) {
                  slot.wasOutOfView = true;
                  if (slot.playing && slot.instance.pause) {
                    slot.instance.pause();
                  } else if (slot.playing) {
                    slot.entry.stop(slot.instance);
                    slot.playing = false;
                    slot.cover.classList.remove("is-preview-playing");
                  }
                } else {
                  if (reduced) {
                    slot.entry.renderFinalFrame(slot.instance);
                    slot.playedInitial = true;
                  } else if (!slot.playedInitial) {
                    slot.playedInitial = true;
                    slot.playing = true;
                    slot.cover.classList.add("is-preview-playing");
                    slot.entry.play(slot.instance);
                  } else if (touch && slot.wasOutOfView && !slot.playing) {
                    // On touch screens, re-entering viewport replays the preview gently
                    slot.wasOutOfView = false;
                    slot.playing = true;
                    slot.cover.classList.add("is-preview-playing");
                    slot.entry.play(slot.instance);
                  } else if (slot.playing && slot.instance.resume) {
                    slot.instance.resume();
                  }
                }
              }
            },
            { threshold: [0, 0.15, 0.4] },
          )
        : null;

    cards.forEach((card) => {
      const id = card.getAttribute("data-play") || "";
      const entry = this.entries.get(id);
      const cover = card.querySelector<HTMLElement>(".game-cover");
      if (!entry || !cover) return;

      // Clear legacy static icon tiles while preserving badge pill
      cover.querySelectorAll(".cover-tile, .preview-canvas, .preview-replay-btn").forEach((n) => n.remove());
      cover.classList.add("has-iso-preview");

      const canvas = document.createElement("canvas");
      canvas.className = "preview-canvas";
      canvas.setAttribute("aria-hidden", "true");
      cover.insertBefore(canvas, cover.firstChild);

      // Subtle touch/keyboard replay chip in bottom-left of cover
      const replayBtn = document.createElement("button");
      replayBtn.type = "button";
      replayBtn.className = "preview-replay-btn";
      replayBtn.setAttribute("aria-label", "Повторить превью");
      replayBtn.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 8a5 5 0 1 1-1.4-3.5"/><path d="M13 3.2v3.3H9.7"/></svg>`;
      cover.appendChild(replayBtn);

      const measure = () => {
        const rect = cover.getBoundingClientRect();
        const width = Math.max(240, Math.round(rect.width || 340));
        const height = Math.max(150, Math.round(rect.height || 184));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        const ctx = canvas.getContext("2d")!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx, width, height, dpr };
      };

      const { ctx, width, height, dpr } = measure();
      let slotRef: AttachedSlot | null = null;

      const instance = entry.mount({
        container: cover,
        canvas,
        ctx,
        width,
        height,
        dpr,
        getGender,
        onComplete: () => {
          if (slotRef) {
            slotRef.playing = false;
            cover.classList.remove("is-preview-playing");
          }
        },
      });

      const triggerPlay = () => {
        if (!slotRef) return;
        if (prefersReducedMotion()) {
          entry.renderFinalFrame(instance);
          return;
        }
        slotRef.playing = true;
        cover.classList.add("is-preview-playing");
        entry.play(instance);
      };

      const onPointerEnter = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        if (!slotRef?.playing) triggerPlay();
      };

      const onReplayClick = (e: MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        triggerPlay();
      };

      card.addEventListener("pointerenter", onPointerEnter);
      replayBtn.addEventListener("click", onReplayClick);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== "undefined") {
        ro = new ResizeObserver(() => {
          const rect = cover.getBoundingClientRect();
          if (rect.width < 10 || rect.height < 10) return;
          const m = measure();
          instance.resize?.(m.width, m.height, m.dpr);
          if (!slotRef?.playing) {
            entry.renderFinalFrame(instance);
          }
        });
        ro.observe(cover);
      }

      const slot: AttachedSlot = {
        id,
        card,
        cover,
        canvas,
        entry,
        instance,
        inView: true,
        playedInitial: false,
        playing: false,
        wasOutOfView: false,
        cleanup: () => {
          card.removeEventListener("pointerenter", onPointerEnter);
          replayBtn.removeEventListener("click", onReplayClick);
          ro?.disconnect();
          entry.stop(instance);
          instance.destroy?.();
        },
      };
      slotRef = slot;
      this.slots.set(id, slot);
      cleanups.push(slot.cleanup);

      // Render crisp first/final static frame immediately while waiting for IO
      if (reduced) {
        entry.renderFinalFrame(instance);
        slot.playedInitial = true;
      }

      if (io) {
        io.observe(card);
      } else if (!reduced) {
        slot.playedInitial = true;
        triggerPlay();
      }
    });

    const onVisChange = () => {
      for (const slot of this.slots.values()) {
        if (document.hidden) {
          slot.instance.pause?.();
        } else if (slot.inView && slot.playing) {
          slot.instance.resume?.();
        }
      }
    };
    document.addEventListener("visibilitychange", onVisChange);

    const teardown = () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVisChange);
      for (const fn of cleanups) fn();
      this.slots.clear();
    };
    return teardown;
  }

  replay(id: string): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    if (prefersReducedMotion()) {
      slot.entry.renderFinalFrame(slot.instance);
      return;
    }
    slot.playing = true;
    slot.cover.classList.add("is-preview-playing");
    slot.entry.play(slot.instance);
  }

  renderFinal(id: string): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    slot.playing = false;
    slot.cover.classList.remove("is-preview-playing");
    slot.entry.renderFinalFrame(slot.instance);
  }

  seekTo(id: string, progress01: number): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    slot.instance.seekTo?.(progress01);
  }

  refreshGender(): void {
    for (const slot of this.slots.values()) {
      if (!slot.playing) {
        slot.entry.renderFinalFrame(slot.instance);
      }
    }
  }

  pauseAll(): void {
    for (const slot of this.slots.values()) {
      if (slot.playing) slot.instance.pause?.();
    }
  }

  resumeAll(): void {
    if (document.hidden) return;
    for (const slot of this.slots.values()) {
      if (slot.inView && slot.playing) slot.instance.resume?.();
    }
  }

  detachAll(): void {
    for (const slot of this.slots.values()) {
      slot.cleanup();
    }
    this.slots.clear();
  }
}

export const X5PreviewRegistry = new PreviewRegistry();

if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__x5PreviewRegistry = X5PreviewRegistry;
}
