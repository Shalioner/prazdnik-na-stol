import { BasketGamePreview } from "./basketPreview";
import { getGamePreviewFactory, registerGamePreview } from "./registry";
import { mountPreviewRunner, type PreviewRunnerHandle } from "./runner";
import type { PreviewVariant } from "./types";

export { BasketGamePreview } from "./basketPreview";
export * from "./basketScenario";
export * from "./registry";
export * from "./runner";
export * from "./types";

/**
 * Регистрирует встроенные превью (пилот: только «Корзина доброты»).
 * Для добавления новой игры в будущем достаточно одного вызова registerGamePreview().
 */
export function ensureDefaultPreviewsRegistered(): void {
  if (!getGamePreviewFactory("basket")) {
    registerGamePreview("basket", () => new BasketGamePreview());
  }
}

/**
 * Монтирует превью-пилот на поддерживаемые карточки на games.html.
 * Вызывается лениво через dynamic import() только когда передан ?preview=a|b|c.
 */
export function mountPilotGamePreviews(
  variant: PreviewVariant,
  root: ParentNode = document,
): PreviewRunnerHandle[] {
  ensureDefaultPreviewsRegistered();
  const handles: PreviewRunnerHandle[] = [];

  // Пилот: активируем ТОЛЬКО карточку "basket" («Корзина доброты»). Остальные 4 карточки не трогаем.
  const cardEl = root.querySelector<HTMLElement>('.game-card[data-play="basket"]');
  const coverEl = cardEl?.querySelector<HTMLElement>(".game-cover");
  if (!cardEl || !coverEl) return handles;

  const badgeEl = coverEl.querySelector<HTMLElement>(".cover-badge");
  if (badgeEl) {
    if (variant === "a") badgeEl.textContent = "35 сек";
    else if (variant === "b") badgeEl.textContent = "35 сек · Чижик";
    else badgeEl.textContent = "35 сек · ×3";
  }

  const handle = mountPreviewRunner({
    gameId: "basket",
    cardEl,
    coverEl,
    variant,
  });
  if (handle) {
    handles.push(handle);
    // Экспонируем контроллер для детерминированного QA и покадровых скриншотов
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__x5PreviewHandles = handles;
    }
  }
  return handles;
}
