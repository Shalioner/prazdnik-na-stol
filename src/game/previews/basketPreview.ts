import { drawStudioOrb } from "../gamesEngine.js";
import {
  clamp01,
  createSeededRng,
  DEFAULT_PREVIEW_DURATION_MS,
  DEFAULT_PREVIEW_SEED,
  easeOutBack,
  easeOutCubic,
  evaluateBasketScenario,
  type BasketFrameState,
  type CatchBurst,
  type CaughtShelfItem,
} from "./basketScenario";
import type {
  GamePreview,
  GamePreviewMountOptions,
  GamePreviewSnapshot,
  PreviewPlaybackState,
  PreviewVariant,
} from "./types";

interface MascotImageSet {
  squirrel: HTMLImageElement | null;
  hedgehog: HTMLImageElement | null;
}

let cachedMascotPromise: Promise<MascotImageSet> | null = null;

/** Ленивая загрузка 2 WebP-маскотов только для варианта "b" (~38 КБ суммарно). */
function loadMascotImagesLazy(): Promise<MascotImageSet> {
  if (cachedMascotPromise) return cachedMascotPromise;
  if (typeof Image === "undefined") {
    cachedMascotPromise = Promise.resolve({ squirrel: null, hedgehog: null });
    return cachedMascotPromise;
  }
  const loadOne = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  cachedMascotPromise = Promise.all([
    loadOne("./assets/mascots/squirrel-jump-wave.webp"),
    loadOne("./assets/mascots/hedgehog-hand-heart.webp"),
  ]).then(([squirrel, hedgehog]) => ({ squirrel, hedgehog }));
  return cachedMascotPromise;
}

/* ==================== 3D-LIKE VOLUMETRIC PRODUCT RENDERERS ==================== */

function drawProductObject(
  ctx: CanvasRenderingContext2D,
  sprite: string,
  x: number,
  y: number,
  radius: number,
  rot: number,
  variant: PreviewVariant,
  shimmerPhase: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  const isCartoon = variant === "b";
  const isPremium = variant === "c";

  // Мягкая подложка / контур для читаемости в мультяшном или тёмном стиле
  if (isCartoon) {
    ctx.shadowColor = "rgba(18, 48, 28, 0.20)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
  } else if (isPremium) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
  } else {
    // Вариант "a" — тёплая мягкая студийная тень
    ctx.shadowColor = "rgba(88, 62, 32, 0.22)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 7;
  }

  switch (sprite) {
    case "mandarin":
      drawVolumetricMandarin(ctx, radius, isCartoon, isPremium);
      break;
    case "apple":
      drawVolumetricApple(ctx, radius, isCartoon, isPremium);
      break;
    case "milk":
      drawVolumetricMilk(ctx, radius, isCartoon, isPremium);
      break;
    case "cheese":
      drawVolumetricCheese(ctx, radius, isCartoon, isPremium);
      break;
    case "cake":
      drawVolumetricCake(ctx, radius, isCartoon, isPremium);
      break;
    case "tea":
      drawVolumetricTea(ctx, radius, isCartoon, isPremium);
      break;
    case "chizhik":
      drawVolumetricChizhikCoin(ctx, radius, shimmerPhase, isCartoon, isPremium);
      break;
    case "magnet":
      drawVolumetricMagnet(ctx, radius, shimmerPhase, isCartoon, isPremium);
      break;
    case "bad":
      drawVolumetricHazard(ctx, radius, isPremium);
      break;
    default:
      drawVolumetricApple(ctx, radius, isCartoon, isPremium);
      break;
  }

  ctx.restore();
}

function drawVolumetricMandarin(
  ctx: CanvasRenderingContext2D,
  r: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  // Слегка сплюснутая сфера спелого мандарина
  const rx = r * 1.04;
  const ry = r * 0.94;

  const grad = ctx.createRadialGradient(-rx * 0.34, -ry * 0.36, r * 0.08, 0, 0, rx * 1.15);
  grad.addColorStop(0, "#ffe49e");
  grad.addColorStop(0.28, "#ff9e2c");
  grad.addColorStop(0.72, "#f0650a");
  grad.addColorStop(1, "#b83a00");

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.06, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Снимаем тень для деталей поверхности
  ctx.shadowColor = "transparent";

  if (isCartoon) {
    ctx.lineWidth = Math.max(2, r * 0.11);
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  } else if (isPremium) {
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(255, 224, 150, 0.42)";
    ctx.stroke();
  }

  // Тёплый отражённый рефлекс снизу (studio bounce light)
  const bounce = ctx.createRadialGradient(rx * 0.18, ry * 0.72, r * 0.04, rx * 0.18, ry * 0.65, rx * 0.65);
  bounce.addColorStop(0, isPremium ? "rgba(95, 210, 120, 0.32)" : "rgba(255, 232, 175, 0.48)");
  bounce.addColorStop(1, "rgba(255, 232, 175, 0)");
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.06, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Мягкий софтбокс-блик сверху-слева
  ctx.fillStyle = "rgba(255, 255, 255, 0.56)";
  ctx.beginPath();
  ctx.ellipse(-rx * 0.34, -ry * 0.28, rx * 0.34, ry * 0.18, -0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
  ctx.beginPath();
  ctx.ellipse(-rx * 0.42, -ry * 0.34, rx * 0.13, ry * 0.08, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Микро-поры кожуры (едва заметная тактильность)
  ctx.fillStyle = "rgba(165, 55, 0, 0.16)";
  const pores = [
    [0.32, 0.18],
    [0.44, 0.35],
    [0.18, 0.42],
    [-0.12, 0.36],
    [0.46, -0.05],
  ];
  for (const [px, py] of pores) {
    ctx.beginPath();
    ctx.arc(px * r, py * r, Math.max(0.8, r * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }

  // Тень под листком на плоде
  ctx.fillStyle = "rgba(120, 38, 0, 0.26)";
  ctx.beginPath();
  ctx.ellipse(r * 0.22, -ry * 0.72, r * 0.36, r * 0.12, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Черенок
  ctx.strokeStyle = "#5b3b16";
  ctx.lineWidth = Math.max(1.8, r * 0.12);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -ry * 0.82);
  ctx.quadraticCurveTo(r * 0.04, -ry * 1.15, r * 0.22, -ry * 1.18);
  ctx.stroke();

  // Объёмный глянцевый лист
  const leafG = ctx.createLinearGradient(0, -ry * 1.1, r * 0.85, -ry * 0.6);
  leafG.addColorStop(0, "#9be84d");
  leafG.addColorStop(0.55, "#46a828");
  leafG.addColorStop(1, "#256812");
  ctx.fillStyle = leafG;
  ctx.beginPath();
  ctx.moveTo(r * 0.06, -ry * 0.88);
  ctx.bezierCurveTo(r * 0.32, -ry * 1.38, r * 0.94, -ry * 1.18, r * 0.86, -ry * 0.78);
  ctx.bezierCurveTo(r * 0.54, -ry * 0.58, r * 0.22, -ry * 0.68, r * 0.06, -ry * 0.88);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.52)";
  ctx.lineWidth = Math.max(1, r * 0.055);
  ctx.beginPath();
  ctx.moveTo(r * 0.16, -ry * 0.88);
  ctx.quadraticCurveTo(r * 0.45, -ry * 1.02, r * 0.72, -ry * 0.88);
  ctx.stroke();
}

function drawVolumetricApple(
  ctx: CanvasRenderingContext2D,
  r: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  const g = ctx.createRadialGradient(-r * 0.34, -r * 0.32, r * 0.08, 0, r * 0.08, r * 1.15);
  g.addColorStop(0, "#e6ff94");
  g.addColorStop(0.32, "#7ed93a");
  g.addColorStop(0.75, "#3fa535");
  g.addColorStop(1, "#1c6316");

  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.64);
  ctx.bezierCurveTo(-r * 0.56, -r * 0.94, -r * 1.14, -r * 0.34, -r * 0.94, r * 0.34);
  ctx.bezierCurveTo(-r * 0.76, r * 0.92, -r * 0.24, r * 1.04, 0, r * 0.86);
  ctx.bezierCurveTo(r * 0.24, r * 1.04, r * 0.76, r * 0.92, r * 0.94, r * 0.34);
  ctx.bezierCurveTo(r * 1.14, -r * 0.34, r * 0.56, -r * 0.94, 0, -r * 0.64);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";

  if (isCartoon) {
    ctx.lineWidth = Math.max(2, r * 0.11);
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  } else if (isPremium) {
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(182, 245, 130, 0.45)";
    ctx.stroke();
  }

  // Ямка у черенка
  ctx.strokeStyle = "rgba(25, 84, 18, 0.34)";
  ctx.lineWidth = Math.max(1.2, r * 0.07);
  ctx.beginPath();
  ctx.arc(0, -r * 0.6, r * 0.24, 0.25, Math.PI - 0.25);
  ctx.stroke();

  // Сочный вертикально-изогнутый блик
  ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.42, -r * 0.14, r * 0.22, r * 0.38, -0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.beginPath();
  ctx.arc(-r * 0.46, -r * 0.32, r * 0.09, 0, Math.PI * 2);
  ctx.fill();

  // Черенок и листик
  ctx.strokeStyle = "#69411b";
  ctx.lineWidth = Math.max(1.8, r * 0.12);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.64);
  ctx.quadraticCurveTo(r * 0.04, -r * 1.05, r * 0.24, -r * 1.12);
  ctx.stroke();

  ctx.fillStyle = "#8ce043";
  ctx.beginPath();
  ctx.moveTo(r * 0.06, -r * 0.84);
  ctx.quadraticCurveTo(r * 0.55, -r * 1.24, r * 0.74, -r * 0.72);
  ctx.quadraticCurveTo(r * 0.38, -r * 0.56, r * 0.06, -r * 0.84);
  ctx.fill();
}

function drawVolumetricMilk(
  ctx: CanvasRenderingContext2D,
  r: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  const w = r * 1.12;
  const h = r * 1.62;

  // Передняя и боковая 2.5D-грани бутылочки/тетрапака
  const bodyG = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  bodyG.addColorStop(0, "#ffffff");
  bodyG.addColorStop(0.55, "#edf6ff");
  bodyG.addColorStop(0.84, "#cce3fb");
  bodyG.addColorStop(1, "#a7ccf2");

  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h * 0.22, w, h * 0.78, r * 0.28);
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Горлышко
  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, -h * 0.18);
  ctx.lineTo(-w * 0.26, -h * 0.46);
  ctx.lineTo(w * 0.26, -h * 0.46);
  ctx.lineTo(w * 0.42, -h * 0.18);
  ctx.closePath();
  ctx.fill();

  if (isCartoon) {
    ctx.lineWidth = Math.max(1.8, r * 0.09);
    ctx.strokeStyle = "#ffffff";
    ctx.strokeRect(-w / 2, -h * 0.22, w, h * 0.78);
  } else if (isPremium) {
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "rgba(210, 236, 255, 0.55)";
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h * 0.22, w, h * 0.78, r * 0.28);
    ctx.stroke();
  }

  // Голубая объёмная крышечка
  const capG = ctx.createLinearGradient(-w * 0.3, -h * 0.62, w * 0.3, -h * 0.44);
  capG.addColorStop(0, "#60c8ff");
  capG.addColorStop(0.6, "#0284c7");
  capG.addColorStop(1, "#035388");
  ctx.fillStyle = capG;
  ctx.beginPath();
  ctx.roundRect(-w * 0.3, -h * 0.60, w * 0.6, h * 0.18, r * 0.12);
  ctx.fill();

  // Синяя глянцевая этикетка
  const lblG = ctx.createLinearGradient(-w * 0.45, 0, w * 0.45, h * 0.32);
  lblG.addColorStop(0, "#38bdf8");
  lblG.addColorStop(0.65, "#0284c7");
  lblG.addColorStop(1, "#0369a1");
  ctx.fillStyle = lblG;
  ctx.beginPath();
  ctx.roundRect(-w * 0.44, -h * 0.02, w * 0.88, h * 0.38, r * 0.14);
  ctx.fill();

  // Белый знак-капля на этикетке
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.05);
  ctx.bezierCurveTo(w * 0.18, h * 0.18, w * 0.16, h * 0.29, 0, h * 0.29);
  ctx.bezierCurveTo(-w * 0.16, h * 0.29, -w * 0.18, h * 0.18, 0, h * 0.05);
  ctx.fill();

  // Вертикальный глянцевый блик стекла/упаковки
  ctx.fillStyle = "rgba(255, 255, 255, 0.66)";
  ctx.beginPath();
  ctx.roundRect(-w * 0.34, -h * 0.16, w * 0.16, h * 0.62, r * 0.08);
  ctx.fill();
}

function drawVolumetricCheese(
  ctx: CanvasRenderingContext2D,
  r: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  // Передняя грань клина
  const frontG = ctx.createLinearGradient(-r, -r * 0.1, r, r * 0.8);
  frontG.addColorStop(0, "#ffdf5e");
  frontG.addColorStop(0.55, "#f59e0b");
  frontG.addColorStop(1, "#c26c03");
  ctx.fillStyle = frontG;
  ctx.beginPath();
  ctx.moveTo(-r * 0.96, -r * 0.06);
  ctx.lineTo(r * 0.96, -r * 0.06);
  ctx.lineTo(r * 0.96, r * 0.62);
  ctx.quadraticCurveTo(r * 0.96, r * 0.78, r * 0.78, r * 0.78);
  ctx.lineTo(-r * 0.78, r * 0.78);
  ctx.quadraticCurveTo(-r * 0.96, r * 0.78, -r * 0.96, r * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Верхняя освещённая грань
  const topG = ctx.createLinearGradient(-r * 0.9, -r * 0.65, r * 0.9, 0);
  topG.addColorStop(0, "#fff8c7");
  topG.addColorStop(1, "#ffd859");
  ctx.fillStyle = topG;
  ctx.beginPath();
  ctx.moveTo(-r * 0.96, -r * 0.06);
  ctx.lineTo(r * 0.56, -r * 0.72);
  ctx.lineTo(r * 0.96, -r * 0.06);
  ctx.closePath();
  ctx.fill();

  if (isCartoon || isPremium) {
    ctx.strokeStyle = isCartoon ? "#ffffff" : "rgba(255, 240, 175, 0.5)";
    ctx.lineWidth = isCartoon ? Math.max(1.8, r * 0.09) : 1.1;
    ctx.stroke();
  }

  // Объёмные утопленные дырочки сыра
  const holes = [
    [-0.36, 0.32, 0.21],
    [0.24, 0.24, 0.16],
    [0.02, 0.56, 0.13],
    [0.58, 0.48, 0.11],
  ];
  for (const [hx, hy, hr] of holes) {
    const hg = ctx.createRadialGradient(
      hx * r + hr * r * 0.2,
      hy * r + hr * r * 0.2,
      hr * r * 0.1,
      hx * r,
      hy * r,
      hr * r,
    );
    hg.addColorStop(0, "#e58907");
    hg.addColorStop(1, "#a65302");
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx * r, hy * r, hr * r, 0, Math.PI * 2);
    ctx.fill();
    // Светлый нижний край лунки
    ctx.strokeStyle = "rgba(255, 245, 195, 0.48)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(hx * r, hy * r, hr * r * 0.92, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
}

function drawVolumetricCake(
  ctx: CanvasRenderingContext2D,
  r: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  // Гофрированная формочка капкейка
  const cupG = ctx.createLinearGradient(-r * 0.7, r * 0.1, r * 0.7, r * 0.85);
  cupG.addColorStop(0, "#f5d093");
  cupG.addColorStop(0.55, "#d89c4c");
  cupG.addColorStop(1, "#a36824");
  ctx.fillStyle = cupG;
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, r * 0.08);
  ctx.lineTo(r * 0.78, r * 0.08);
  ctx.lineTo(r * 0.56, r * 0.84);
  ctx.quadraticCurveTo(0, r * 0.96, -r * 0.56, r * 0.84);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Рёбра формочки
  ctx.strokeStyle = "rgba(120, 68, 12, 0.25)";
  ctx.lineWidth = 1.2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.24, r * 0.12);
    ctx.lineTo(i * r * 0.17, r * 0.82);
    ctx.stroke();
  }

  // Пышный сливочный крем (2 яруса)
  const cream1 = ctx.createRadialGradient(-r * 0.28, -r * 0.12, r * 0.08, 0, 0, r * 0.95);
  cream1.addColorStop(0, "#ffffff");
  cream1.addColorStop(0.7, "#fff1f2");
  cream1.addColorStop(1, "#f5c2ca");
  ctx.fillStyle = cream1;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.04, r * 0.92, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  const cream2 = ctx.createRadialGradient(-r * 0.2, -r * 0.36, r * 0.06, 0, -r * 0.24, r * 0.65);
  cream2.addColorStop(0, "#ffffff");
  cream2.addColorStop(0.75, "#ffe4e8");
  cream2.addColorStop(1, "#f2b6c2");
  ctx.fillStyle = cream2;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.26, r * 0.64, r * 0.30, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isCartoon || isPremium) {
    ctx.strokeStyle = isCartoon ? "#ffffff" : "rgba(255, 224, 232, 0.45)";
    ctx.lineWidth = isCartoon ? 1.8 : 1;
    ctx.stroke();
  }

  // Глянцевая вишенка сверху
  const cherryG = ctx.createRadialGradient(-r * 0.14, -r * 0.72, r * 0.04, 0, -r * 0.62, r * 0.38);
  cherryG.addColorStop(0, "#ff99aa");
  cherryG.addColorStop(0.45, "#e30613");
  cherryG.addColorStop(1, "#8c030c");
  ctx.fillStyle = cherryG;
  ctx.beginPath();
  ctx.arc(0, -r * 0.62, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.11, -r * 0.72, r * 0.1, r * 0.06, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawVolumetricTea(
  ctx: CanvasRenderingContext2D,
  r: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  // Ручка кружки
  ctx.strokeStyle = "#3fa535";
  ctx.lineWidth = Math.max(3, r * 0.2);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(r * 0.64, r * 0.1, r * 0.34, -Math.PI * 0.48, Math.PI * 0.48);
  ctx.stroke();

  const mugG = ctx.createLinearGradient(-r * 0.75, 0, r * 0.75, 0);
  mugG.addColorStop(0, "#8ce043");
  mugG.addColorStop(0.35, "#4eb83a");
  mugG.addColorStop(0.85, "#2b7e1e");
  mugG.addColorStop(1, "#1e5914");

  ctx.fillStyle = mugG;
  ctx.beginPath();
  ctx.roundRect(-r * 0.72, -r * 0.42, r * 1.44, r * 1.24, [r * 0.18, r * 0.18, r * 0.42, r * 0.42]);
  ctx.fill();
  ctx.shadowColor = "transparent";

  if (isCartoon || isPremium) {
    ctx.strokeStyle = isCartoon ? "#ffffff" : "rgba(180, 245, 160, 0.45)";
    ctx.lineWidth = isCartoon ? 1.8 : 1;
    ctx.stroke();
  }

  // Ободок и чай внутри
  ctx.fillStyle = "#dcfce7";
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.4, r * 0.68, r * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#b45309";
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.39, r * 0.54, r * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Вертикальный глянец керамики
  ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
  ctx.beginPath();
  ctx.roundRect(-r * 0.54, -r * 0.18, r * 0.2, r * 0.78, r * 0.1);
  ctx.fill();
}

function drawVolumetricChizhikCoin(
  ctx: CanvasRenderingContext2D,
  r: number,
  shimmerPhase: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  // Тёплое золотое сияние вокруг жетона
  const halo = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.55);
  halo.addColorStop(0, "rgba(250, 204, 21, 0.45)");
  halo.addColorStop(1, "rgba(250, 204, 21, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
  ctx.fill();

  // Ободок-фаска золотой монеты
  const rimG = ctx.createLinearGradient(-r, -r, r, r);
  rimG.addColorStop(0, "#fff7b8");
  rimG.addColorStop(0.45, "#facc15");
  rimG.addColorStop(1, "#b45309");
  ctx.fillStyle = rimG;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Внутренний диск
  const faceG = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.08, 0, 0, r);
  faceG.addColorStop(0, "#fff9cc");
  faceG.addColorStop(0.55, "#facc15");
  faceG.addColorStop(1, "#ca8a04");
  ctx.fillStyle = faceG;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  ctx.fill();

  if (isCartoon || isPremium) {
    ctx.strokeStyle = isCartoon ? "#ffffff" : "rgba(255, 245, 190, 0.72)";
    ctx.lineWidth = isCartoon ? 2.2 : 1.3;
    ctx.stroke();
  }

  // Движущийся диагональный блик-отражение
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  ctx.clip();
  const sweepX = ((shimmerPhase * 1.4) % 2.4 - 1.2) * r * 1.5;
  ctx.rotate(-0.45);
  ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
  ctx.fillRect(sweepX - r * 0.22, -r * 1.3, r * 0.44, r * 2.6);
  ctx.restore();

  // Чёткий тёмный шильд ×1.1
  ctx.fillStyle = "#1c1917";
  ctx.beginPath();
  ctx.roundRect(-r * 0.68, -r * 0.26, r * 1.36, r * 0.56, r * 0.28);
  ctx.fill();

  ctx.fillStyle = "#fde047";
  ctx.font = `900 ${Math.max(9, Math.round(r * 0.46))}px "Instrument Sans", Inter, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("×1.1", 0, r * 0.03);
}

function drawVolumetricMagnet(
  ctx: CanvasRenderingContext2D,
  r: number,
  shimmerPhase: number,
  isCartoon: boolean,
  isPremium: boolean,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(shimmerPhase * 8);
  const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * (1.45 + pulse * 0.2));
  aura.addColorStop(0, "rgba(99, 102, 241, 0.36)");
  aura.addColorStop(1, "rgba(99, 102, 241, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r * (1.45 + pulse * 0.2), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isPremium ? "#1e1b4b" : "#eef2ff";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = isCartoon ? "#ffffff" : "#6366f1";
  ctx.lineWidth = isCartoon ? 2.4 : 2;
  ctx.stroke();

  const mgG = ctx.createLinearGradient(-r * 0.5, -r * 0.5, r * 0.5, r * 0.5);
  mgG.addColorStop(0, "#818cf8");
  mgG.addColorStop(1, "#4338ca");
  ctx.strokeStyle = mgG;
  ctx.lineWidth = r * 0.34;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, -r * 0.36);
  ctx.lineTo(-r * 0.42, r * 0.08);
  ctx.arc(0, r * 0.08, r * 0.42, Math.PI, 0, true);
  ctx.lineTo(r * 0.42, -r * 0.36);
  ctx.stroke();

  // Металлические наконечники
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.roundRect(-r * 0.59, -r * 0.56, r * 0.34, r * 0.24, r * 0.08);
  ctx.roundRect(r * 0.25, -r * 0.56, r * 0.34, r * 0.24, r * 0.08);
  ctx.fill();
}

function drawVolumetricHazard(
  ctx: CanvasRenderingContext2D,
  r: number,
  isPremium: boolean,
): void {
  const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.4);
  glow.addColorStop(0, "rgba(227, 6, 19, 0.35)");
  glow.addColorStop(1, "rgba(227, 6, 19, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#e30613";
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.lineCap = "round";
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
    ctx.lineTo(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98);
    ctx.stroke();
  }

  const g = ctx.createRadialGradient(-r * 0.26, -r * 0.26, r * 0.06, 0, 0, r * 0.8);
  g.addColorStop(0, "#ff99aa");
  g.addColorStop(0.55, "#e30613");
  g.addColorStop(1, "#7f0410");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";

  if (isPremium) {
    ctx.strokeStyle = "rgba(255, 160, 175, 0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(2, r * 0.13);
  ctx.beginPath();
  ctx.moveTo(-r * 0.24, -r * 0.24);
  ctx.lineTo(r * 0.24, r * 0.24);
  ctx.moveTo(r * 0.24, -r * 0.24);
  ctx.lineTo(-r * 0.24, r * 0.24);
  ctx.stroke();
}

/* ==================== 2-LAYER 3D BASKET WITH NESTLED ITEMS ==================== */

const NESTLED_SLOTS: Array<{ dx: number; dy: number; rot: number; scale: number }> = [
  { dx: -29, dy: -17, rot: -0.22, scale: 0.96 },
  { dx: 27, dy: -20, rot: 0.15, scale: 1.0 },
  { dx: -10, dy: -23, rot: -0.08, scale: 1.0 },
  { dx: 12, dy: -17, rot: 0.22, scale: 0.92 },
  { dx: -22, dy: -29, rot: -0.14, scale: 0.92 },
  { dx: 21, dy: -29, rot: 0.18, scale: 0.90 },
  { dx: 0, dy: -36, rot: 0.04, scale: 0.96 },
];

function drawBasketAssembly(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: BasketFrameState,
  variant: PreviewVariant,
): void {
  const bx = state.basketX * w;
  const baseY = h * (variant === "c" ? 0.77 : 0.785);
  const scale = Math.min(w / 340, h / 196) * (variant === "b" ? 1.08 : 1.12);

  // Усиливаем squash & stretch для мультяшного варианта b
  const sqAmp = variant === "b" ? 1.45 : variant === "c" ? 0.7 : 1.0;
  const sx = 1 + (state.squashX - 1) * sqAmp;
  const sy = 1 + (state.squashY - 1) * sqAmp;
  const by = baseY + state.basketBounceY * scale * (variant === "b" ? 1.25 : 0.85);

  // Контактная тень на полке/полу
  ctx.save();
  ctx.translate(bx, baseY + 26 * scale);
  const shadowRx = 58 * scale * sx;
  const shadowRy = 11 * scale;
  const shG = ctx.createRadialGradient(0, 0, 6 * scale, 0, 0, shadowRx);
  if (variant === "c") {
    shG.addColorStop(0, "rgba(63, 165, 53, 0.34)");
    shG.addColorStop(0.55, "rgba(0, 0, 0, 0.55)");
    shG.addColorStop(1, "rgba(0, 0, 0, 0)");
  } else if (variant === "a") {
    shG.addColorStop(0, "rgba(68, 52, 28, 0.28)");
    shG.addColorStop(0.6, "rgba(68, 52, 28, 0.10)");
    shG.addColorStop(1, "rgba(68, 52, 28, 0)");
  } else {
    shG.addColorStop(0, "rgba(25, 84, 34, 0.26)");
    shG.addColorStop(1, "rgba(25, 84, 34, 0)");
  }
  ctx.fillStyle = shG;
  ctx.beginPath();
  ctx.ellipse(0, 0, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(state.basketTilt);
  ctx.scale(scale * sx, scale * sy);

  // Силовые дуги магнита
  if (state.magnetStrength > 0.02) {
    for (let ring = 0; ring < 2; ring++) {
      const rr = 66 + ring * 16 + Math.sin(state.t * 28 + ring) * 4;
      ctx.strokeStyle =
        variant === "c"
          ? `rgba(129, 140, 248, ${0.42 * state.magnetStrength * (1 - ring * 0.35)})`
          : `rgba(99, 102, 241, ${0.38 * state.magnetStrength * (1 - ring * 0.35)})`;
      ctx.lineWidth = variant === "c" ? 1.6 : 2.8;
      ctx.beginPath();
      ctx.arc(0, -14, rr, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();
    }
  }

  // Задняя дуга ручки
  ctx.strokeStyle = variant === "c" ? "#3fa535" : "#225a16";
  ctx.lineWidth = variant === "c" ? 4.2 : 5.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, -15, 39, Math.PI * 1.06, Math.PI * 1.94);
  ctx.stroke();

  // Внутренняя тёмная полость корзины (задняя стенка)
  const cavityG = ctx.createLinearGradient(0, -24, 0, 6);
  if (variant === "c") {
    cavityG.addColorStop(0, "#10281c");
    cavityG.addColorStop(1, "#06110b");
  } else {
    cavityG.addColorStop(0, "#245c14");
    cavityG.addColorStop(1, "#123409");
  }
  ctx.fillStyle = cavityG;
  ctx.beginPath();
  ctx.ellipse(0, -14, 52, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Пойманные продукты, физически уложенные ВНУТРЬ корзины!
  const normalCaught: CaughtShelfItem[] = [];
  let chizhikItem: CaughtShelfItem | null = null;
  for (const item of state.caughtItems) {
    if (item.isChizhik) chizhikItem = item;
    else normalCaught.push(item);
  }
  normalCaught.forEach((item, idx) => {
    const slot = NESTLED_SLOTS[idx % (NESTLED_SLOTS.length - 1)];
    const popY = (1 - Math.min(1.2, item.settle)) * -18;
    const itemR = 15.5 * slot.scale * clamp01(0.45 + item.settle * 0.55);
    drawProductObject(
      ctx,
      item.sprite,
      slot.dx,
      slot.dy + popY,
      itemR,
      slot.rot,
      variant,
      state.t * 4,
    );
  });
  if (chizhikItem) {
    const topSlot = NESTLED_SLOTS[NESTLED_SLOTS.length - 1];
    const popY = (1 - Math.min(1.2, chizhikItem.settle)) * -20;
    const hover = Math.sin(state.t * Math.PI * 4) * 1.5 * (1 - state.finalPoseFactor * 0.6);
    drawProductObject(
      ctx,
      "chizhik",
      topSlot.dx,
      topSlot.dy + popY + hover,
      16 * topSlot.scale * clamp01(0.4 + chizhikItem.settle * 0.6),
      topSlot.rot,
      variant,
      state.t * 5 + 0.5,
    );
  }

  // Передний 3D-корпус корзины
  const shellG = ctx.createLinearGradient(-56, -16, 56, 26);
  if (variant === "c") {
    shellG.addColorStop(0, "#1c3b2a");
    shellG.addColorStop(0.5, "#142c20");
    shellG.addColorStop(1, "#0c1d15");
  } else if (state.magnetStrength > 0.25) {
    shellG.addColorStop(0, "#7c83ff");
    shellG.addColorStop(0.5, "#5b61ee");
    shellG.addColorStop(1, "#3730a3");
  } else if (variant === "b") {
    shellG.addColorStop(0, "#97ee47");
    shellG.addColorStop(0.5, "#57c22c");
    shellG.addColorStop(1, "#2f8515");
  } else {
    // Вариант "a": мягкий студийный X5 зелёный
    shellG.addColorStop(0, "#76d13f");
    shellG.addColorStop(0.48, "#3fa535");
    shellG.addColorStop(1, "#256d1d");
  }

  const traceShellPath = () => {
    ctx.beginPath();
    ctx.moveTo(-54, -14);
    ctx.quadraticCurveTo(0, -8, 54, -14);
    ctx.quadraticCurveTo(49, 24, 34, 24);
    ctx.lineTo(-34, 24);
    ctx.quadraticCurveTo(-49, 24, -54, -14);
    ctx.closePath();
  };

  ctx.fillStyle = shellG;
  traceShellPath();
  ctx.fill();

  // Мягкий объёмный рельеф рёбер корзины
  ctx.strokeStyle =
    variant === "c" ? "rgba(63, 165, 53, 0.28)" : "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 1.4;
  for (const rx of [-32, -16, 16, 32]) {
    ctx.beginPath();
    ctx.moveTo(rx, -9);
    ctx.lineTo(rx * 0.76, 21);
    ctx.stroke();
  }

  // Окантовка именно внешнего контура корпуса
  traceShellPath();
  ctx.lineWidth = variant === "b" ? 3.2 : variant === "c" ? 1.6 : 2.2;
  ctx.strokeStyle =
    variant === "c"
      ? state.feverGlow > 0.3
        ? "#5fd154"
        : "rgba(95, 209, 84, 0.72)"
      : "rgba(255, 255, 255, 0.88)";
  ctx.stroke();

  // Верхний глянцевый ободок
  ctx.fillStyle =
    variant === "c" ? "rgba(110, 231, 120, 0.25)" : "rgba(255, 255, 255, 0.34)";
  ctx.beginPath();
  ctx.roundRect(-44, -10, 88, 5, 2.5);
  ctx.fill();

  // Фирменная пилюля X5
  if (variant === "c") {
    ctx.fillStyle = "rgba(63, 165, 53, 0.20)";
    ctx.strokeStyle = "rgba(95, 209, 84, 0.85)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-30, -1, 60, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e8fce6";
    ctx.font = '800 9.5px "Instrument Sans", Inter, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.magnetStrength > 0.25 ? "МАГНИТ" : "X5 ДОБРО", 0, 8.5);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(-31, -1, 62, 19, 9.5);
    ctx.fill();
    ctx.fillStyle = state.magnetStrength > 0.25 ? "#4338ca" : "#256d1d";
    ctx.font = '800 9.8px "Instrument Sans", Inter, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.magnetStrength > 0.25 ? "МАГНИТ" : "X5 ДОБРО", 0, 9);
  }

  ctx.restore();
}

/* ==================== BACKGROUNDS, PARTICLES, HUD PER VARIANT ==================== */

function drawBackgroundA(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: BasketFrameState,
): void {
  // Тёплая студийная циклорама (Дринкит-вайб)
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#fdf7ec");
  bg.addColorStop(0.55, "#f3f7eb");
  bg.addColorStop(1, "#e5f0db");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Мягкий студийный софтбокс сверху-слева
  const keyLight = ctx.createRadialGradient(w * 0.26, h * 0.16, 10, w * 0.26, h * 0.2, w * 0.72);
  keyLight.addColorStop(0, "rgba(255, 252, 240, 0.92)");
  keyLight.addColorStop(0.55, "rgba(255, 246, 224, 0.34)");
  keyLight.addColorStop(1, "rgba(255, 246, 224, 0)");
  ctx.fillStyle = keyLight;
  ctx.fillRect(0, 0, w, h);

  // Тёплое золотистое свечение при комбо ×3
  if (state.feverGlow > 0.01) {
    const fg = ctx.createRadialGradient(w * 0.5, h * 0.62, 12, w * 0.5, h * 0.62, w * 0.56);
    fg.addColorStop(0, `rgba(255, 214, 112, ${0.34 * state.feverGlow})`);
    fg.addColorStop(0.6, `rgba(116, 209, 78, ${0.14 * state.feverGlow})`);
    fg.addColorStop(1, "rgba(255, 214, 112, 0)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w, h);
  }

  // Глубина резкости (DOF) — мягкие размытые студийные сферы через drawStudioOrb из движка
  const drift = Math.sin(state.t * Math.PI * 2) * 5;
  drawStudioOrb(ctx, w * 0.12, h * 0.30 + drift, 36, "rgba(255, 206, 148, 0.34)", "rgba(255, 190, 120, 0)");
  drawStudioOrb(ctx, w * 0.88, h * 0.34 - drift, 48, "rgba(155, 224, 118, 0.30)", "rgba(95, 175, 45, 0)");
  drawStudioOrb(ctx, w * 0.78, h * 0.14 + drift * 0.5, 24, "rgba(255, 226, 155, 0.36)", "rgba(255, 226, 155, 0)");

  // Студийная бесшовная полка/столешница внизу
  const shelfY = h * 0.79;
  const shelfG = ctx.createLinearGradient(0, shelfY, 0, h);
  shelfG.addColorStop(0, "#f5efe3");
  shelfG.addColorStop(0.28, "#ebe5d7");
  shelfG.addColorStop(1, "#dde4d5");
  ctx.fillStyle = shelfG;
  ctx.beginPath();
  ctx.moveTo(0, shelfY + 6);
  ctx.quadraticCurveTo(w * 0.5, shelfY - 6, w, shelfY + 6);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Мягкий край столешницы
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, shelfY + 6);
  ctx.quadraticCurveTo(w * 0.5, shelfY - 6, w, shelfY + 6);
  ctx.stroke();

  // Спроецированные мягкие тени на столе от летящих продуктов (добавляет реальную глубину!)
  for (const d of state.drops) {
    if (d.y < 0 || d.y > 0.88) continue;
    const proximity = clamp01((d.y + 0.1) / 0.9);
    const rx = 18 * (0.4 + 0.7 * proximity);
    ctx.fillStyle = `rgba(92, 68, 36, ${0.15 * proximity * d.alpha})`;
    ctx.beginPath();
    ctx.ellipse(d.x * w, shelfY + 18, rx, rx * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBackgroundB(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: BasketFrameState,
  mascots: MascotImageSet,
): void {
  // Яркий мультяшный градиент неба
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, state.feverGlow > 0.4 ? "#fff3bf" : "#e3f8ec");
  sky.addColorStop(0.65, "#f4fde9");
  sky.addColorStop(1, "#c9f2a8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Солнечные лучи при комбо ×3
  if (state.feverGlow > 0.05) {
    ctx.save();
    ctx.translate(w * 0.5, h * 0.72);
    ctx.rotate(state.t * 0.45);
    const rays = 12;
    ctx.fillStyle = `rgba(255, 232, 130, ${0.26 * state.feverGlow})`;
    for (let i = 0; i < rays; i++) {
      const a0 = (i * Math.PI * 2) / rays;
      const a1 = a0 + Math.PI / rays;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, w * 0.9, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Пухлые мультяшные облачка
  const drawCloud = (cx: number, cy: number, s: number) => {
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    ctx.beginPath();
    ctx.arc(cx, cy, 16 * s, 0, Math.PI * 2);
    ctx.arc(cx + 14 * s, cy - 5 * s, 14 * s, 0, Math.PI * 2);
    ctx.arc(cx + 26 * s, cy + 1 * s, 12 * s, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(w * 0.14 + state.t * 8, h * 0.24, 0.95);
  drawCloud(w * 0.74 - state.t * 6, h * 0.20, 0.85);

  // Зелёная лужайка-холм внизу
  const hillG = ctx.createLinearGradient(0, h * 0.74, 0, h);
  hillG.addColorStop(0, "#75d948");
  hillG.addColorStop(1, "#3fa535");
  ctx.fillStyle = hillG;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.80);
  ctx.quadraticCurveTo(w * 0.5, h * 0.71, w, h * 0.80);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Наши маскоты Белка (слева) и Ёжик (справа) в кадре!
  const hop = Math.abs(Math.sin(state.t * Math.PI * 6)) * 5 * (1 - state.finalPoseFactor * 0.65);
  const mascotH = h * 0.56;

  if (mascots.squirrel && mascots.squirrel.complete && mascots.squirrel.naturalWidth > 0) {
    const aspect = mascots.squirrel.naturalWidth / mascots.squirrel.naturalHeight;
    const mh = mascotH;
    const mw = mh * aspect;
    const enter = easeOutBack(clamp01(state.t / 0.18 + state.finalPoseFactor));
    const sx = w * 0.15 - (1 - enter) * 34;
    const sy = h * 0.95 - mh - hop;
    ctx.save();
    ctx.shadowColor = "rgba(25, 65, 22, 0.22)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(mascots.squirrel, sx - mw * 0.5, sy, mw, mh);
    ctx.restore();
  }

  if (mascots.hedgehog && mascots.hedgehog.complete && mascots.hedgehog.naturalWidth > 0) {
    const aspect = mascots.hedgehog.naturalWidth / mascots.hedgehog.naturalHeight;
    const mh = mascotH * 0.94;
    const mw = mh * aspect;
    // Ёжик выпрыгивает при наборе серии (t >= 0.45) и остаётся в финале (левее кнопки повтора)
    const enter = easeOutBack(clamp01((state.t - 0.35) / 0.22 + state.finalPoseFactor));
    if (enter > 0.02) {
      const hx = w * 0.80 + (1 - enter) * 38;
      const hy = h * 0.94 - mh - hop * 0.8;
      ctx.save();
      ctx.globalAlpha = clamp01(enter * 1.4);
      ctx.shadowColor = "rgba(25, 65, 22, 0.22)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.drawImage(mascots.hedgehog, hx - mw * 0.5, hy, mw, mh);
      ctx.restore();
    }
  }
}

function drawBackgroundC(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: BasketFrameState,
): void {
  // Благородный тёмный градиентный фон
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#0a1611");
  bg.addColorStop(0.52, "#11251c");
  bg.addColorStop(1, "#07100c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Едва заметная архитектурная сетка и направляющие
  ctx.strokeStyle = "rgba(120, 220, 140, 0.05)";
  ctx.lineWidth = 1;
  const step = Math.max(28, Math.round(w / 10));
  for (let gx = step; gx < w; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }

  // Тонкая световая аура X5 за корзиной
  const glowR = w * (0.34 + 0.14 * state.feverGlow);
  const aura = ctx.createRadialGradient(state.basketX * w, h * 0.74, 8, state.basketX * w, h * 0.74, glowR);
  aura.addColorStop(0, `rgba(63, 165, 53, ${0.30 + 0.18 * state.feverGlow})`);
  aura.addColorStop(0.55, `rgba(63, 165, 53, ${0.09 + 0.07 * state.feverGlow})`);
  aura.addColorStop(1, "rgba(63, 165, 53, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  // Горизонтная тонкая световая линия под корзиной
  const lineY = h * 0.86;
  const lineG = ctx.createLinearGradient(w * 0.12, lineY, w * 0.88, lineY);
  lineG.addColorStop(0, "rgba(95, 209, 84, 0)");
  lineG.addColorStop(0.5, "rgba(95, 209, 84, 0.42)");
  lineG.addColorStop(1, "rgba(95, 209, 84, 0)");
  ctx.strokeStyle = lineG;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, lineY);
  ctx.lineTo(w * 0.88, lineY);
  ctx.stroke();

  // В премиум-режиме рисуем тонкие траекторные дуги к корзине для падающих предметов
  for (const d of state.drops) {
    if (d.kind === "bad") continue;
    ctx.save();
    ctx.strokeStyle =
      d.magnetPull > 0.1
        ? `rgba(129, 140, 248, ${0.28 * d.alpha})`
        : `rgba(95, 209, 84, ${0.22 * d.alpha})`;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(d.x * w, d.y * h);
    ctx.quadraticCurveTo(d.x * w, h * 0.64, state.basketX * w, h * 0.72);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBursts(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bursts: CatchBurst[],
  variant: PreviewVariant,
): void {
  for (const b of bursts) {
    const cx = b.x * w;
    const cy = b.y * h;
    const fade = clamp01(1 - b.age);

    if (variant === "c") {
      // Минималистичные световые кольца-рипплы
      const ringR = 12 + easeOutCubic(b.age) * 44;
      ctx.save();
      ctx.strokeStyle = b.isSpecial ? "#fde047" : "#5fd154";
      ctx.globalAlpha = fade * 0.75;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      // Детерминированные частицы / звёздочки
      const rng = createSeededRng(b.seedOffset);
      const count = variant === "b" ? 11 : 7;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (rng() - 0.5) * 0.4;
        const speed = (variant === "b" ? 48 : 34) * (0.55 + rng() * 0.7);
        const px = cx + Math.cos(ang) * speed * easeOutCubic(b.age);
        const py = cy + Math.sin(ang) * speed * easeOutCubic(b.age) + b.age * b.age * 20;
        const pr = (variant === "b" ? 4.4 : 3.2) * fade;
        ctx.save();
        ctx.globalAlpha = fade * 0.92;
        ctx.fillStyle = i % 3 === 0 ? "#fde047" : i % 3 === 1 ? b.color : "#ffffff";
        if (variant === "b" && i % 2 === 0) {
          drawTinyStar(ctx, px, py, pr * 1.35);
        } else {
          ctx.beginPath();
          ctx.arc(px, py, Math.max(0.8, pr), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Всплывающий текст очков/комбо
    const ty = cy - 16 - easeOutCubic(b.age) * 26;
    ctx.save();
    ctx.globalAlpha = clamp01((1 - b.age) * 1.45);
    ctx.font =
      variant === "c"
        ? `700 12px "Instrument Sans", Inter, sans-serif`
        : `800 13.5px "Instrument Sans", Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (variant !== "c") {
      ctx.lineWidth = variant === "b" ? 4.5 : 3.5;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
      ctx.strokeText(b.label, cx, ty);
      ctx.fillStyle = b.isSpecial ? "#b45309" : "#22651a";
    } else {
      ctx.fillStyle = b.isSpecial ? "#fde047" : "#a7f3a0";
    }
    ctx.fillText(b.label, cx, ty);
    ctx.restore();
  }
}

function drawTinyStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.42;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    else ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
}

function drawHudOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: BasketFrameState,
  variant: PreviewVariant,
): void {
  const pad = 12;
  const scoreScale = 1 + state.scorePop * 0.14;
  const comboScale = 1 + state.comboPop * 0.22;

  if (variant === "c") {
    // Премиальная редакционная типографика в верхней полосе
    ctx.save();
    ctx.translate(pad + 2, pad + 2);
    ctx.fillStyle = "rgba(205, 240, 212, 0.56)";
    ctx.font = '700 9.5px "Instrument Sans", Inter, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("СЧЁТ", 0, 0);

    ctx.save();
    ctx.translate(0, 12);
    ctx.scale(scoreScale, scoreScale);
    ctx.fillStyle = "#f4fbf5";
    ctx.font = '800 22px "Instrument Sans", Inter, sans-serif';
    ctx.fillText(String(state.score), 0, 0);
    ctx.restore();
    ctx.restore();

    // Правый верх: чёткое кольцо комбо ×3 + мини-тег ×1.1
    const cx = w - pad - 24;
    const cy = pad + 22;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(comboScale, comboScale);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();

    const pct = clamp01(state.combo / 5);
    ctx.strokeStyle = state.comboMult >= 3 ? "#5fd154" : "#86efac";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = '800 13px "Instrument Sans", Inter, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`×${state.comboMult}`, 0, 1);
    ctx.restore();

    if (state.chizhikBoost) {
      ctx.save();
      ctx.fillStyle = "rgba(250, 204, 21, 0.16)";
      ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(w - pad - 96, pad + 11, 44, 22, 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fde047";
      ctx.font = '800 10.5px "Instrument Sans", Inter, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("×1.1", w - pad - 74, pad + 22.5);
      ctx.restore();
    }
    return;
  }

  // Варианты "a" (студийное матовое стекло) и "b" (сочные глянцевые капсулы)
  ctx.save();
  ctx.translate(pad, pad);
  ctx.scale(scoreScale, scoreScale);
  ctx.fillStyle = variant === "b" ? "rgba(255, 255, 255, 0.95)" : "rgba(255, 255, 255, 0.84)";
  ctx.strokeStyle = variant === "b" ? "#3fa535" : "rgba(63, 165, 53, 0.22)";
  ctx.lineWidth = variant === "b" ? 2 : 1.1;
  ctx.beginPath();
  ctx.roundRect(0, 0, 84, 28, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#193022";
  ctx.font = '800 14px "Instrument Sans", Inter, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(String(state.score), 11, 14.5);

  ctx.fillStyle = "#5c7062";
  ctx.font = '700 10px "Instrument Sans", Inter, sans-serif';
  ctx.fillText("очков", 43, 14.5);
  ctx.restore();

  // Капсула комбо ×3 (справа-сверху, без перекрытия бейджа в правом углу — ставим рядом со счётом!)
  if (state.comboMult >= 2 || state.finalPoseFactor > 0.1) {
    ctx.save();
    ctx.translate(pad + 92, pad);
    ctx.scale(comboScale, comboScale);
    const pillG = ctx.createLinearGradient(0, 0, 68, 28);
    if (state.comboMult >= 3) {
      pillG.addColorStop(0, "#46b83b");
      pillG.addColorStop(1, "#247d1c");
    } else {
      pillG.addColorStop(0, "#f59e0b");
      pillG.addColorStop(1, "#d97706");
    }
    ctx.fillStyle = pillG;
    ctx.beginPath();
    ctx.roundRect(0, 0, 74, 28, 14);
    ctx.fill();

    if (variant === "b") {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = "#ffffff";
    ctx.font = '800 11.5px "Instrument Sans", Inter, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`КОМБО ×${state.comboMult}`, 37, 14.5);
    ctx.restore();
  }

  // Тонкий золотой маркер Чижик ×1.1 внизу-слева при поимке (для "a" и "b")
  if (state.chizhikBoost && variant === "a") {
    ctx.save();
    ctx.globalAlpha = clamp01(state.chizhikGlow);
    ctx.fillStyle = "rgba(255, 250, 224, 0.90)";
    ctx.strokeStyle = "rgba(217, 155, 0, 0.42)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pad, h - pad - 22, 74, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#92400e";
    ctx.font = '800 10.5px "Instrument Sans", Inter, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Чижик ×1.1", pad + 37, h - pad - 10.5);
    ctx.restore();
  }
}

/* ==================== GAME PREVIEW IMPLEMENTATION ==================== */

export class BasketGamePreview implements GamePreview {
  public readonly id = "basket";

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private variant: PreviewVariant = "a";
  private durationMs = DEFAULT_PREVIEW_DURATION_MS;
  private seed = DEFAULT_PREVIEW_SEED;
  private onStateChange?: (state: PreviewPlaybackState) => void;
  private resizeObserver: ResizeObserver | null = null;
  private rafId = 0;
  private playing = false;
  private startTs = 0;
  private currentProgress = 0;
  private lastSnapshot: GamePreviewSnapshot = evaluateBasketScenario(0, DEFAULT_PREVIEW_SEED).snapshot;
  private mascots: MascotImageSet = { squirrel: null, hedgehog: null };
  private width = 360;
  private height = 196;

  public mount(target: HTMLCanvasElement | HTMLElement, opts: GamePreviewMountOptions): void {
    this.stop();
    this.variant = opts.variant;
    this.durationMs = opts.durationMs ?? DEFAULT_PREVIEW_DURATION_MS;
    this.seed = opts.seed ?? DEFAULT_PREVIEW_SEED;
    this.onStateChange = opts.onStateChange;

    const isCanvas =
      (typeof HTMLCanvasElement !== "undefined" && target instanceof HTMLCanvasElement) ||
      target.tagName === "CANVAS";
    if (isCanvas) {
      this.canvas = target as HTMLCanvasElement;
    } else {
      const c = document.createElement("canvas");
      c.className = "preview-canvas";
      target.appendChild(c);
      this.canvas = c;
    }

    this.ctx = this.canvas.getContext?.("2d") ?? null;
    this.syncSize();

    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      this.resizeObserver?.disconnect();
      this.resizeObserver = new ResizeObserver(() => {
        this.syncSize();
        this.drawAt(this.currentProgress);
      });
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    if (this.variant === "b") {
      loadMascotImagesLazy().then((loaded) => {
        this.mascots = loaded;
        // Перерисовываем текущий кадр, когда WebP-маскоты готовы
        this.drawAt(this.currentProgress);
      });
    }
  }

  public play(): void {
    if (!this.canvas) return;
    this.stop();
    this.playing = true;
    this.currentProgress = 0;
    this.startTs = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.onStateChange?.("playing");
    this.drawAt(0);

    const tick = (now: number) => {
      if (!this.playing) return;
      const elapsed = Math.max(0, now - this.startTs);
      const t = clamp01(elapsed / this.durationMs);
      this.drawAt(t);
      if (t >= 1) {
        this.playing = false;
        this.rafId = 0;
        this.onStateChange?.("final");
        return;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public renderFinalFrame(): void {
    this.stop();
    this.drawAt(1);
    this.onStateChange?.("final");
  }

  public stop(): void {
    this.playing = false;
    if (this.rafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = 0;
  }

  public seek(progress: number): GamePreviewSnapshot {
    this.stop();
    const t = clamp01(progress);
    this.drawAt(t);
    return this.lastSnapshot;
  }

  public getSnapshot(): GamePreviewSnapshot {
    return this.lastSnapshot;
  }

  private syncSize(): void {
    if (!this.canvas) return;
    const parent = this.canvas.parentElement;
    const rect = parent?.getBoundingClientRect?.();
    const w = rect && rect.width > 40 ? Math.round(rect.width) : 360;
    const h = rect && rect.height > 40 ? Math.round(rect.height) : 196;
    const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    if (this.ctx && typeof this.ctx.setTransform === "function") {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private drawAt(tNorm: number): void {
    this.currentProgress = clamp01(tNorm);
    const state = evaluateBasketScenario(this.currentProgress, this.seed);
    this.lastSnapshot = state.snapshot;

    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    // 1. Фон и студийный свет
    if (this.variant === "a") drawBackgroundA(ctx, w, h, state);
    else if (this.variant === "b") drawBackgroundB(ctx, w, h, state, this.mascots);
    else drawBackgroundC(ctx, w, h, state);

    // 2. Падающие продукты (с мягким шлейфом скорости/магнита)
    const itemScale = Math.min(w / 340, h / 196);
    for (const d of state.drops) {
      // Шлейф движения
      if (this.variant !== "c") {
        for (const tr of d.trail) {
          ctx.save();
          ctx.globalAlpha = tr.alpha * d.alpha;
          ctx.fillStyle = d.magnetPull > 0.15 ? "#818cf8" : d.color;
          ctx.beginPath();
          ctx.arc(tr.x * w, tr.y * h, 6 * itemScale, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.save();
      ctx.globalAlpha = d.alpha;
      const baseR = (d.kind === "bad" ? 16 : d.kind === "chizhik" ? 18 : 17.5) * itemScale * d.scale;
      drawProductObject(ctx, d.sprite, d.x * w, d.y * h, baseR, d.rot, this.variant, state.t * 5);
      ctx.restore();
    }

    // 3. Объёмная двухслойная корзина X5 с пойманными продуктами внутри
    drawBasketAssembly(ctx, w, h, state, this.variant);

    // 4. Вспышки/частицы/рипплы и всплывающие очки
    drawBursts(ctx, w, h, state.bursts, this.variant);

    // 5. Типографика очков и комбо
    drawHudOverlay(ctx, w, h, state, this.variant);
  }
}
