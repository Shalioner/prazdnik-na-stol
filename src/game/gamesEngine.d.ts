export interface BasketGoodItem {
  sprite: string;
  id: string;
  name: string;
  color: string;
  pts: number;
}

export const BASKET_GOOD_ITEMS: BasketGoodItem[];
export function computeBasketComboMultiplier(combo: number): number;
export function drawStudioOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  c1: string,
  c2: string,
): void;

export interface X5GameContext {
  gender?: string;
  regionsData?: unknown;
  chizhik?: boolean;
  onSoundToggle?: (muted: boolean) => void;
  onFinish?: (
    gameId: string,
    score: number,
    won: boolean,
    extras?: Record<string, any>,
  ) => void;
}

export const X5GamesEngine: {
  sfx: {
    muted: boolean;
    setMuted(v: boolean): void;
    click(): void;
    flap(): void;
    pickup(combo?: number): void;
    powerup(): void;
    scan(): void;
    bad(): void;
    win(): void;
    over(): void;
  };
  start(gameId: string, root: HTMLElement, ctxInfo?: X5GameContext): () => void;
};
