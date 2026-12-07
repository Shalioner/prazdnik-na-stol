/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FUNDCORE_ONLY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  MatteNavigation?: {
    mount(el: HTMLElement): { destroy?(): void; reset?(): void };
  };
  SLNavigationInstance?: unknown;
  X5Sprites?: unknown;
  X5GamesEngine?: unknown;
  __x5ForceHour?: number;
  __x5TimeInfo?: Record<string, unknown>;
  __x5RoomLoaded?: boolean;
  __x5YawOverride?: number;
  __x5ForceHeatPos?: number;
  __x5DebugEat?: () => void;
  __x5EatTime?: () => number;
  __x5DebugEvent?: (eventId: string) => void;
  __x5DebugTime?: () => number;
  __x5Ready?: () => boolean;
  __x5BathDebug?: unknown;
  __x5LastSpin?: unknown;
  syncDeviceLighting?: () => void;
}
