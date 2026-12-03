import { createGamePreview } from "./registry";
import type {
  GamePreview,
  PreviewPlaybackState,
  PreviewVariant,
} from "./types";

export interface PreviewRunnerOptions {
  gameId: string;
  cardEl: HTMLElement;
  coverEl: HTMLElement;
  variant: PreviewVariant;
  durationMs?: number;
  seed?: number;
  reducedMotion?: boolean;
  /** Позволяет подменить IntersectionObserver в unit-тестах. */
  observerFactory?: (
    cb: (entries: Array<{ isIntersecting: boolean }>) => void,
    options?: IntersectionObserverInit,
  ) => { observe(el: Element): void; disconnect(): void };
}

export interface PreviewRunnerHandle {
  readonly preview: GamePreview;
  getState(): PreviewPlaybackState;
  replay(): void;
  renderFinalFrame(): void;
  destroy(): void;
}

export function detectPrefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Управляет жизненным циклом анимированного превью на карточке:
 * - IntersectionObserver: стартует, когда карточка видима; пауза при уходе за экран
 * - Проигрывается один раз, затем замирает на финальном кадре
 * - Hover (десктоп) / tap по превью (тач) или клик по кнопке повтора запускает превью заново
 * - prefers-reduced-motion -> сразу renderFinalFrame() без анимации
 */
export function mountPreviewRunner(opts: PreviewRunnerOptions): PreviewRunnerHandle | null {
  const preview = createGamePreview(opts.gameId);
  if (!preview) return null;

  const reducedMotion =
    typeof opts.reducedMotion === "boolean"
      ? opts.reducedMotion
      : detectPrefersReducedMotion();

  let state: PreviewPlaybackState = "idle";
  let hasPlayedInitial = false;
  let isVisible = false;
  let destroyed = false;

  const canvas = document.createElement("canvas");
  canvas.className = "preview-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.previewCanvas = opts.gameId;

  const replayBtn = document.createElement("button");
  replayBtn.type = "button";
  replayBtn.className = "preview-replay-btn";
  replayBtn.title = "Повторить превью";
  replayBtn.setAttribute("aria-label", "Повторить превью игры");
  replayBtn.innerHTML = `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 10a6.5 6.5 0 1 1-1.6-4.3"/><path d="M16.5 3.8v3.6h-3.6"/></svg>`;

  opts.cardEl.dataset.previewVariant = opts.variant;
  opts.coverEl.classList.add("has-live-preview");
  opts.coverEl.dataset.previewState = state;
  opts.coverEl.prepend(canvas);
  opts.coverEl.appendChild(replayBtn);

  const setState = (next: PreviewPlaybackState) => {
    state = next;
    opts.coverEl.dataset.previewState = next;
    replayBtn.classList.toggle("visible", next === "final" && !reducedMotion);
  };

  preview.mount(canvas, {
    variant: opts.variant,
    durationMs: opts.durationMs,
    seed: opts.seed,
    reducedMotion,
    onStateChange: setState,
  });

  const triggerPlay = () => {
    if (destroyed) return;
    if (reducedMotion) {
      preview.renderFinalFrame();
      setState("final");
      return;
    }
    hasPlayedInitial = true;
    preview.play();
  };

  const triggerFinal = () => {
    if (destroyed) return;
    preview.renderFinalFrame();
    setState("final");
  };

  const handleVisibility = (visible: boolean) => {
    if (destroyed) return;
    isVisible = visible;
    if (visible) {
      if (reducedMotion) {
        triggerFinal();
      } else if (!hasPlayedInitial || state === "paused") {
        triggerPlay();
      }
    } else if (state === "playing") {
      preview.stop();
      setState("paused");
    }
  };

  let observer: { observe(el: Element): void; disconnect(): void } | null = null;
  if (opts.observerFactory) {
    observer = opts.observerFactory(
      (entries) => {
        const entry = entries[0];
        if (entry) handleVisibility(Boolean(entry.isIntersecting));
      },
      { threshold: 0.25 },
    );
    observer.observe(opts.cardEl);
  } else if (typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) handleVisibility(Boolean(entry.isIntersecting));
      },
      { threshold: 0.25 },
    );
    observer.observe(opts.cardEl);
  } else {
    // Fallback для сред без IntersectionObserver
    handleVisibility(true);
  }

  // Hover на десктопе переигрывает превью после завершения
  const onCardPointerEnter = (e: PointerEvent) => {
    if (e.pointerType === "touch" || reducedMotion) return;
    if (state === "final" && isVisible) {
      triggerPlay();
    }
  };

  // На тач-экране тап по шапке превью в финальном кадре перезапускает анимацию
  // и подавляет всплывающий click, чтобы не открывать модалку игры вместо повтора.
  let suppressNextCoverClick = false;
  const onCoverPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || reducedMotion) return;
    if (state === "final") {
      suppressNextCoverClick = true;
      e.stopPropagation();
      triggerPlay();
    }
  };
  const onCoverClick = (e: MouseEvent) => {
    if (!suppressNextCoverClick) return;
    suppressNextCoverClick = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const onReplayClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    triggerPlay();
  };

  opts.cardEl.addEventListener("pointerenter", onCardPointerEnter);
  opts.coverEl.addEventListener("pointerdown", onCoverPointerDown);
  opts.coverEl.addEventListener("click", onCoverClick);
  replayBtn.addEventListener("click", onReplayClick);

  return {
    preview,
    getState: () => state,
    replay: triggerPlay,
    renderFinalFrame: triggerFinal,
    destroy() {
      destroyed = true;
      preview.stop();
      observer?.disconnect();
      opts.cardEl.removeEventListener("pointerenter", onCardPointerEnter);
      opts.coverEl.removeEventListener("pointerdown", onCoverPointerDown);
      opts.coverEl.removeEventListener("click", onCoverClick);
      replayBtn.removeEventListener("click", onReplayClick);
      canvas.remove();
      replayBtn.remove();
      delete opts.cardEl.dataset.previewVariant;
      opts.coverEl.classList.remove("has-live-preview");
      delete opts.coverEl.dataset.previewState;
    },
  };
}
