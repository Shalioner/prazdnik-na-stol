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
    pickup(combo?: number): void;
    powerup(): void;
    scan(): void;
    bad(): void;
    win(): void;
    over(): void;
  };
  start(gameId: string, root: HTMLElement, ctxInfo?: X5GameContext): () => void;
};
