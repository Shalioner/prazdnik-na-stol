import type { GamePreview, GamePreviewFactory } from "./types";

const previewRegistry = new Map<string, GamePreviewFactory>();

/**
 * Регистрирует превью для игры по её id (например, "basket", "match3" и т.д.).
 * Добавление новой игры в систему превью — ровно один вызов registerGamePreview.
 */
export function registerGamePreview(id: string, factory: GamePreviewFactory): void {
  previewRegistry.set(id, factory);
}

export function getGamePreviewFactory(id: string): GamePreviewFactory | undefined {
  return previewRegistry.get(id);
}

export function createGamePreview(id: string): GamePreview | null {
  const factory = previewRegistry.get(id);
  return factory ? factory() : null;
}

export function listRegisteredPreviewIds(): string[] {
  return [...previewRegistry.keys()];
}

export function clearPreviewRegistry(): void {
  previewRegistry.clear();
}
