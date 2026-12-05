import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { DecorColorOption } from "../core/types";

export interface PbrMapSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function toTex(
  c: HTMLCanvasElement,
  repX = 1,
  repY = 1,
  srgb = true,
  isMobile = false,
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repX, repY);
  t.anisotropy = isMobile ? 2 : 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function shiftHex(hex: string, lumDelta: number): string {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, lumDelta);
  return `#${c.getHexString()}`;
}

/* Shared lightweight cached textures (marked shared so disposeObject3D never frees them) */
let _contactShadowTex: THREE.CanvasTexture | null = null;
let _warmHaloTex: THREE.CanvasTexture | null = null;
let _warmMirrorTex: THREE.CanvasTexture | null = null;
let _pieTopTex: THREE.CanvasTexture | null = null;

function markShared<T extends THREE.Texture>(tex: T): T {
  tex.userData.__shared = true;
  return tex;
}

export function getContactShadowTex(): THREE.CanvasTexture {
  if (_contactShadowTex) return _contactShadowTex;
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, "rgba(28,22,16,0.44)");
  g.addColorStop(0.55, "rgba(28,22,16,0.18)");
  g.addColorStop(1, "rgba(28,22,16,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  _contactShadowTex = markShared(t);
  return _contactShadowTex;
}

export function getWarmHaloTex(): THREE.CanvasTexture {
  if (_warmHaloTex) return _warmHaloTex;
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, "rgba(255,226,164,0.82)");
  g.addColorStop(0.45, "rgba(255,210,136,0.28)");
  g.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  _warmHaloTex = markShared(t);
  return _warmHaloTex;
}

export function getWarmMirrorTex(): THREE.CanvasTexture {
  if (_warmMirrorTex) return _warmMirrorTex;
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0.0, "#faf6ef");
  g.addColorStop(0.32, "#f1e8da");
  g.addColorStop(0.48, "#fcf9f3");
  g.addColorStop(0.66, "#e6dac7");
  g.addColorStop(1.0, "#dcd0bc");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Subtle diagonal reflection highlights
  ctx.fillStyle = "rgba(255,255,255,0.34)";
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(82, 0);
  ctx.lineTo(0, 118);
  ctx.lineTo(0, 62);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.20)";
  ctx.beginPath();
  ctx.moveTo(135, 0);
  ctx.lineTo(162, 0);
  ctx.lineTo(0, 224);
  ctx.lineTo(0, 196);
  ctx.closePath();
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  _warmMirrorTex = markShared(t);
  return _warmMirrorTex;
}

export function makeContactShadowPlane(w: number, d: number, opacity = 0.46): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  return m;
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((o: any) => {
    if (o.isMesh || o.isSprite) {
      if (o.geometry && !o.geometry.userData?.__shared) {
        o.geometry.dispose?.();
      }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || m.userData?.__shared) continue;
        for (const k of ["map", "bumpMap", "roughnessMap", "emissiveMap", "alphaMap"]) {
          const tex = m[k];
          if (tex && !tex.userData?.__shared) tex.dispose?.();
        }
        m.dispose?.();
      }
    }
  });
}

function enableShadows(group: THREE.Object3D, cast = true, receive = true): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o.material instanceof THREE.MeshBasicMaterial)) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
}

function makeBrassMat(hex = "#d4ae5c", roughness = 0.24): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    metalness: 0.84,
    roughness,
  });
}

/* ============================================================================
 * 1. PROCEDURAL PBR TEXTURES (Adaptive 512px Desktop / 256px Mobile)
 * ========================================================================== */

export function makeWoodGrainMaps(baseHex: string, isMobile = false): PbrMapSet {
  const S = isMobile ? 256 : 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rand = mulberry32(baseHex.split("").reduce((s, ch) => s + ch.charCodeAt(0) * 31, 7));

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);

  const dark = shiftHex(baseHex, -0.14);
  const light = shiftHex(baseHex, 0.08);
  const lines = isMobile ? 48 : 88;
  for (let i = 0; i < lines; i++) {
    const y = rand() * S;
    ctx.strokeStyle = i % 3 === 0 ? light : dark;
    ctx.globalAlpha = 0.07 + rand() * 0.1;
    ctx.lineWidth = 1 + rand() * (S / 128);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      S * 0.3,
      y + (rand() - 0.5) * 14,
      S * 0.7,
      y + (rand() - 0.5) * 14,
      S,
      y + (rand() - 0.5) * 6,
    );
    ctx.stroke();

    bctx.strokeStyle = i % 2 === 0 ? "rgba(170,170,170,0.22)" : "rgba(95,95,95,0.22)";
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(S, y);
    bctx.stroke();
  }
  ctx.globalAlpha = 1;
  return {
    map: toTex(c, 1.5, 1.5, true, isMobile),
    bumpMap: toTex(bc, 1.5, 1.5, false, isMobile),
  };
}

export function makeFabricMaps(baseHex: string, isMobile = false): PbrMapSet {
  const S = isMobile ? 128 : 256;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rand = mulberry32(baseHex.split("").reduce((s, ch) => s + ch.charCodeAt(0) * 17, 13));

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);

  const step = 4;
  for (let y = 0; y < S; y += step) {
    for (let x = 0; x < S; x += step) {
      const alt = ((x + y) / step) % 2 === 0;
      const n = (rand() - 0.5) * 16;
      ctx.fillStyle = alt ? "rgba(255,255,255,0.055)" : "rgba(35,24,14,0.05)";
      ctx.fillRect(x, y, step - 1, step - 1);
      const bv = Math.max(60, Math.min(200, Math.round((alt ? 156 : 104) + n)));
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, step - 1, step - 1);
    }
  }
  return {
    map: toTex(c, 6, 6, true, isMobile),
    bumpMap: toTex(bc, 6, 6, false, isMobile),
  };
}

export function makeKnitMaps(baseHex: string, isMobile = false): PbrMapSet {
  const S = isMobile ? 128 : 256;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#686868";
  bctx.fillRect(0, 0, S, S);

  const dark = shiftHex(baseHex, -0.1);
  const hi = shiftHex(baseHex, 0.08);
  const colW = S / 8;
  const rowH = S / 16;
  for (let col = 0; col < 8; col++) {
    const cx = col * colW + colW * 0.5;
    for (let row = 0; row < 16; row++) {
      const cy = row * rowH + rowH * 0.5;
      // Left & right chevron stitch loops
      for (const side of [-1, 1]) {
        ctx.strokeStyle = side < 0 ? hi : dark;
        ctx.lineWidth = colW * 0.24;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx + side * colW * 0.32, cy - rowH * 0.35);
        ctx.lineTo(cx, cy + rowH * 0.35);
        ctx.stroke();

        bctx.strokeStyle = side < 0 ? "#dcdcdc" : "#b8b8b8";
        bctx.lineWidth = colW * 0.24;
        bctx.lineCap = "round";
        bctx.beginPath();
        bctx.moveTo(cx + side * colW * 0.32, cy - rowH * 0.35);
        bctx.lineTo(cx, cy + rowH * 0.35);
        bctx.stroke();
      }
    }
  }
  return {
    map: toTex(c, 3, 2, true, isMobile),
    bumpMap: toTex(bc, 3, 2, false, isMobile),
  };
}

export function makePlaidThrowMaps(mainHex: string, stripe1Hex: string, stripe2Hex: string, isMobile = false): PbrMapSet {
  const S = isMobile ? 128 : 256;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  ctx.fillStyle = mainHex;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);

  const step = S / 4;
  ctx.fillStyle = stripe1Hex;
  ctx.globalAlpha = 0.42;
  for (let i = 0; i < S; i += step) {
    ctx.fillRect(i, 0, step * 0.16, S);
    ctx.fillRect(0, i, S, step * 0.16);
  }
  ctx.fillStyle = stripe2Hex;
  ctx.globalAlpha = 0.28;
  for (let i = step * 0.48; i < S; i += step) {
    ctx.fillRect(i, 0, step * 0.08, S);
    ctx.fillRect(0, i, S, step * 0.08);
  }
  ctx.globalAlpha = 1;
  for (let y = 0; y < S; y += 4) {
    bctx.fillStyle = y % 8 === 0 ? "#a8a8a8" : "#6a6a6a";
    bctx.fillRect(0, y, S, 2);
  }
  return {
    map: toTex(c, 2, 2, true, isMobile),
    bumpMap: toTex(bc, 2, 2, false, isMobile),
  };
}

export function makeTravertineMaps(baseHex = "#f2ede3", isMobile = false): PbrMapSet {
  const S = isMobile ? 128 : 256;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rand = mulberry32(4177);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#888888";
  bctx.fillRect(0, 0, S, S);
  const vein = shiftHex(baseHex, -0.1);
  for (let i = 0; i < 24; i++) {
    const y = rand() * S;
    ctx.strokeStyle = vein;
    ctx.globalAlpha = 0.16 + rand() * 0.14;
    ctx.lineWidth = 1.5 + rand() * 5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(S * 0.35, y + (rand() - 0.5) * 18, S * 0.65, y + (rand() - 0.5) * 18, S, y + (rand() - 0.5) * 10);
    ctx.stroke();
    bctx.strokeStyle = "rgba(110,110,110,0.35)";
    bctx.lineWidth = 1.5;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(S, y);
    bctx.stroke();
  }
  ctx.globalAlpha = 1;
  return {
    map: toTex(c, 1, 1, true, isMobile),
    bumpMap: toTex(bc, 1, 1, false, isMobile),
  };
}

export function makeLampshadeTex(baseHex = "#f6ead4", trimHex = "#2e9b3a", isMobile = false): THREE.CanvasTexture {
  const S = isMobile ? 128 : 256;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  const pleatCount = 28;
  for (let i = 0; i < pleatCount; i++) {
    const x = (i / pleatCount) * S;
    const w = S / pleatCount;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.16)" : "rgba(110,82,48,0.09)";
    ctx.fillRect(x, 0, w, S);
  }
  // Delicate top and bottom sage/accent piping bands
  ctx.fillStyle = trimHex;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(0, S * 0.04, S, S * 0.032);
  ctx.fillRect(0, S * 0.925, S, S * 0.04);
  ctx.globalAlpha = 1;
  return toTex(c, 1, 1, true, isMobile);
}

function makeCeramicSpeckleTex(baseHex = "#f6f1e6", bandHex = "#2e9b3a"): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const rand = mulberry32(991);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = bandHex;
  ctx.fillRect(0, 52, 128, 12);
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = "rgba(95,78,58,0.22)";
    ctx.fillRect(rand() * 128, rand() * 128, 1.5, 1.5);
  }
  return toTex(c, 1, 1, true, true);
}

function getPieTopTex(): THREE.CanvasTexture {
  if (_pieTopTex) return _pieTopTex;
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 126);
  g.addColorStop(0, "#e6a44e");
  g.addColorStop(0.68, "#d48636");
  g.addColorStop(1, "#a86122");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Apple charlotte radial slice pattern + powdered sugar dusting
  ctx.strokeStyle = "rgba(255,235,195,0.42)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20);
    ctx.lineTo(128 + Math.cos(a) * 105, 128 + Math.sin(a) * 105);
    ctx.stroke();
  }
  const rand = mulberry32(733);
  ctx.fillStyle = "rgba(255,250,240,0.45)";
  for (let i = 0; i < 240; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 112;
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 1.2 + rand() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  _pieTopTex = markShared(toTex(c, 1, 1, true, false));
  return _pieTopTex;
}

function makeBookCoverTex(title: string, bgHex: string, accentHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = accentHex;
  ctx.fillRect(18, 18, 220, 12);
  ctx.fillRect(18, 226, 220, 12);
  ctx.beginPath();
  ctx.arc(128, 145, 42, 0, Math.PI * 2);
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.25;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#223328";
  ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, 128, 86);
  return toTex(c, 1, 1, true, true);
}

/* ============================================================================
 * 2. FLOOR, WALL, RUG, TV, GALLERY & CLOCK TEXTURES (UPGRADE_PLAN P1 & P2)
 * ========================================================================== */

export function makeRoomFloorMaps(mode: string, colorOpt: DecorColorOption | null, isMobile: boolean): PbrMapSet {
  const S = isMobile ? 256 : 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rand = mulberry32(mode.length * 101 + (colorOpt?.id?.length || 1) * 37);

  if (mode === "concrete_whitebox") {
    ctx.fillStyle = "#b8bab7";
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = "#828282";
    bctx.fillRect(0, 0, S, S);
    const specks = isMobile ? 1200 : 2800;
    for (let i = 0; i < specks; i++) {
      const v = 166 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgb(${v},${v + 1},${v - 1})`;
      const rx = rand() * S;
      const ry = rand() * S;
      ctx.fillRect(rx, ry, 3, 3);
      bctx.fillStyle = `rgb(${v - 40},${v - 40},${v - 40})`;
      bctx.fillRect(rx, ry, 2, 2);
    }
    ctx.strokeStyle = "rgba(85,87,85,0.2)";
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, S / 2 - 2, S / 2 - 2);
    ctx.strokeRect(S / 2, S / 2, S / 2 - 2, S / 2 - 2);
  } else if (mode === "terrazzo") {
    const bg = colorOpt?.color || "#ece8df";
    const accent = colorOpt?.accent || "#2e9b3a";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = "#8a8a8a";
    bctx.fillRect(0, 0, S, S);
    const chips = [accent, "#86a884", "#d6a46e", "#cf7b5a", "#e6c45a", "#a2a8a0", "#ffffff", "#dfd3be"];
    const count = isMobile ? 240 : 520;
    for (let i = 0; i < count; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = (2 + rand() * 6.5) * (S / 256);
      ctx.fillStyle = chips[Math.floor(rand() * chips.length)];
      ctx.beginPath();
      const sides = 4 + Math.floor(rand() * 3);
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2 + rand() * 0.4;
        const rr = r * (0.65 + rand() * 0.5);
        if (k === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      bctx.fillStyle = "#9d9d9d";
      bctx.fillRect(x - 1, y - 1, 2, 2);
    }
  } else {
    // Rich 4-tone herringbone parquet (oak / pine / walnut) with wood grain & soft seams!
    const baseHex =
      colorOpt?.color ||
      ({ oak: "#c6925c", pine: "#d9b98a", walnut: "#7c5234" } as Record<string, string>)[mode] ||
      "#c6925c";
    const tones = [
      shiftHex(baseHex, -0.055),
      baseHex,
      shiftHex(baseHex, 0.045),
      shiftHex(baseHex, 0.085),
    ];
    const seamCol = shiftHex(baseHex, -0.18);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = "#b0b0b0";
    bctx.fillRect(0, 0, S, S);

    const drawGrid = (targetCtx: CanvasRenderingContext2D, isBump: boolean) => {
      targetCtx.save();
      targetCtx.translate(S / 2, S / 2);
      targetCtx.rotate(Math.PI / 4);
      targetCtx.translate(-S, -S);
      const pw = (S / 256) * 28;
      const ph = (S / 256) * 9.5;
      const rows = Math.ceil((S * 2.2) / ph);
      const cols = Math.ceil((S * 2.2) / pw);
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const x = col * pw + (r % 2) * ph;
          const y = r * ph;
          if (!isBump) {
            targetCtx.fillStyle = tones[(r * 5 + col * 3 + Math.floor(rand() * 2)) % tones.length];
            targetCtx.fillRect(x + 0.6, y + 0.6, pw - 1.2, ph - 1.2);
            // Subtle wood grain line inside plank
            targetCtx.strokeStyle = "rgba(80,45,15,0.08)";
            targetCtx.lineWidth = 0.9;
            targetCtx.beginPath();
            targetCtx.moveTo(x + 2, y + ph * 0.45);
            targetCtx.quadraticCurveTo(x + pw * 0.5, y + ph * (0.25 + rand() * 0.5), x + pw - 2, y + ph * 0.55);
            targetCtx.stroke();
            // Gentle seam (half the contrast of the old harsh grid!)
            targetCtx.strokeStyle = seamCol;
            targetCtx.globalAlpha = 0.36;
            targetCtx.lineWidth = 0.9;
            targetCtx.strokeRect(x, y, pw, ph);
            targetCtx.globalAlpha = 1;
          } else {
            targetCtx.fillStyle = "#c4c4c4";
            targetCtx.fillRect(x + 1, y + 1, pw - 2, ph - 2);
            targetCtx.strokeStyle = "#626262";
            targetCtx.lineWidth = 1.2;
            targetCtx.strokeRect(x, y, pw, ph);
          }
        }
      }
      targetCtx.restore();
    };
    drawGrid(ctx, false);
    drawGrid(bctx, true);
  }

  return {
    map: toTex(c, 3.0, 2.4, true, isMobile),
    bumpMap: toTex(bc, 3.0, 2.4, false, isMobile),
  };
}

export function makeRoomWallMaps(mode: string, colorOpt: DecorColorOption | null, isMobile: boolean): PbrMapSet {
  const S = isMobile ? 256 : 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rand = mulberry32(mode.length * 199 + (colorOpt?.id?.length || 1) * 53);

  bctx.fillStyle = "#848484";
  bctx.fillRect(0, 0, S, S);

  if (mode === "whitebox_plaster") {
    ctx.fillStyle = "#e7e8e4";
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < (isMobile ? 900 : 1800); i++) {
      const v = 222 + Math.floor(rand() * 24);
      ctx.fillStyle = `rgb(${v},${v + 1},${v - 2})`;
      ctx.fillRect(rand() * S, rand() * S, 4, 4);
    }
  } else if (mode === "brick_loft") {
    const base = colorOpt?.color || "#e0c8b8";
    ctx.fillStyle = "#dfd9d0";
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = "#555555";
    bctx.fillRect(0, 0, S, S);
    const brickH = S / 16;
    const brickW = S / 8;
    for (let r = 0; r < 16; r++) {
      const off = (r % 2) * (brickW / 2);
      for (let x = -brickW; x < S + brickW; x += brickW) {
        const shade = ((r * 3 + Math.round(x)) % 3 - 1) * 0.035;
        ctx.fillStyle = shiftHex(base, shade);
        ctx.fillRect(x + off + 2, r * brickH + 2, brickW - 4, brickH - 4);
        bctx.fillStyle = "#cccccc";
        bctx.fillRect(x + off + 2, r * brickH + 2, brickW - 4, brickH - 4);
      }
    }
  } else if (mode === "botanical") {
    const bg = colorOpt?.color || "#e5ebd8";
    const accent = colorOpt?.accent || "#5a914f";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    if (colorOpt?.id === "sticker_dots") {
      // d08 airy pastel polka-dots + subtle X5 leaf motifs
      const step = S / 8;
      for (let y = step * 0.5; y < S; y += step) {
        for (let x = step * 0.5; x < S; x += step) {
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.22;
          ctx.beginPath();
          ctx.arc(x, y, S * 0.018, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    } else {
      const step = S / 5;
      for (let y = step * 0.4; y < S; y += step) {
        for (let x = step * 0.4; x < S; x += step) {
          ctx.strokeStyle = accent;
          ctx.globalAlpha = 0.22;
          ctx.lineWidth = S / 220;
          ctx.beginPath();
          ctx.moveTo(x, y + step * 0.28);
          ctx.quadraticCurveTo(x + step * 0.08, y, x + step * 0.02, y - step * 0.26);
          ctx.stroke();
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.24;
          for (const [dx, dy, ang] of [[-0.1, -0.04, -0.6], [0.11, 0.04, 0.55], [-0.08, 0.14, -0.5], [0.09, -0.14, 0.5]] as const) {
            ctx.beginPath();
            ctx.ellipse(x + step * dx, y + step * dy, step * 0.11, step * 0.052, ang, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    }
  } else if (mode === "stripe") {
    const bg = colorOpt?.color || "#ece1cd";
    const stripe = colorOpt?.accent || shiftHex(bg, -0.07);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    const sw = S / 16;
    ctx.fillStyle = stripe;
    for (let x = 0; x < S; x += sw * 2) {
      ctx.fillRect(x, 0, sw * 0.9, S);
    }
    // Fine woven wallpaper grain
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 2);
  } else {
    // Cream or Sage plaster/linen texture
    const bg = colorOpt?.color || (mode === "sage" ? "#d1dfcc" : "#ede2d0");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    const count = isMobile ? 650 : 1400;
    for (let i = 0; i < count; i++) {
      const rx = rand() * S;
      const ry = rand() * S;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.065)" : "rgba(110,80,45,0.038)";
      ctx.fillRect(rx, ry, 5, 5);
      bctx.fillStyle = i % 2 === 0 ? "rgba(145,145,145,0.22)" : "rgba(115,115,115,0.22)";
      bctx.fillRect(rx, ry, 4, 4);
    }
  }

  return {
    map: toTex(c, 2, 1, true, isMobile),
    bumpMap: toTex(bc, 2, 1, false, isMobile),
  };
}

export function makeRoomRugMaps(
  modelId: string,
  colorOpt: DecorColorOption | null,
  isMobile: boolean,
): PbrMapSet {
  const S = isMobile ? 256 : 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bctx] = makeCanvas(S, S);
  const rand = mulberry32(modelId.length * 61 + (colorOpt?.id?.length || 1) * 19);
  const primary = colorOpt?.color || "#efe7d8";
  const accent = colorOpt?.accent || "#6b9662";

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);

  if (modelId === "jute_round") {
    const darkRing = shiftHex(primary, -0.14);
    const hiRing = shiftHex(primary, 0.08);
    for (let r = S * 0.035; r < S * 0.49; r += S * 0.022) {
      ctx.strokeStyle = Math.round(r) % 2 === 0 ? darkRing : hiRing;
      ctx.lineWidth = S * 0.008;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, r, 0, Math.PI * 2);
      ctx.stroke();

      bctx.strokeStyle = Math.round(r) % 2 === 0 ? "#b8b8b8" : "#626262";
      bctx.lineWidth = S * 0.009;
      bctx.beginPath();
      bctx.arc(S / 2, S / 2, r, 0, Math.PI * 2);
      bctx.stroke();
    }
    // Crisp woven contrast border ring
    ctx.strokeStyle = accent;
    ctx.lineWidth = S * 0.032;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S * 0.42, 0, Math.PI * 2);
    ctx.stroke();
  } else if (modelId === "rug_pebble") {
    // Organic sculpted cloud rug with flowing inner border & soft pile speckle
    ctx.strokeStyle = accent;
    ctx.lineWidth = S * 0.022;
    ctx.beginPath();
    ctx.ellipse(S * 0.5, S * 0.5, S * 0.36, S * 0.32, -0.12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = shiftHex(primary, -0.12);
    ctx.lineWidth = S * 0.01;
    ctx.setLineDash([S * 0.025, S * 0.018]);
    ctx.beginPath();
    ctx.ellipse(S * 0.5, S * 0.5, S * 0.25, S * 0.21, -0.12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Rectangular plush fringed rug with rich patterns per colorId
    const cid = colorOpt?.id || "cream_berber";
    if (cid === "terra_plaid") {
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.26;
      const step = S / 6;
      for (let i = step * 0.5; i < S; i += step) {
        ctx.fillRect(i, 0, step * 0.16, S);
        ctx.fillRect(0, i, S, step * 0.16);
      }
      ctx.globalAlpha = 0.14;
      for (let i = step * 0.9; i < S; i += step) {
        ctx.fillRect(i, 0, step * 0.08, S);
        ctx.fillRect(0, i, S, step * 0.08);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = accent;
      ctx.lineWidth = S * 0.022;
      ctx.strokeRect(S * 0.055, S * 0.055, S * 0.89, S * 0.89);
    } else if (cid === "green_soft" || cid === "mustard_geo") {
      // Scandi diamond lattice + double frame border!
      ctx.strokeStyle = accent;
      ctx.lineWidth = S * 0.02;
      ctx.strokeRect(S * 0.055, S * 0.055, S * 0.89, S * 0.89);
      ctx.lineWidth = S * 0.009;
      ctx.setLineDash([S * 0.026, S * 0.018]);
      ctx.strokeRect(S * 0.095, S * 0.095, S * 0.81, S * 0.81);
      ctx.setLineDash([]);
      // Interlocking diamonds
      ctx.lineWidth = S * 0.014;
      for (const cx of [S * 0.35, S * 0.65]) {
        ctx.beginPath();
        ctx.moveTo(cx, S * 0.2);
        ctx.lineTo(cx + S * 0.19, S * 0.5);
        ctx.lineTo(cx, S * 0.8);
        ctx.lineTo(cx - S * 0.19, S * 0.5);
        ctx.closePath();
        ctx.stroke();
      }
    } else {
      // Berber cream plush with subtle diamond braid trellis
      ctx.strokeStyle = shiftHex(primary, -0.14);
      ctx.lineWidth = S * 0.01;
      const cell = S / 4;
      for (let r = 0; r < 4; r++) {
        for (let k = 0; k < 4; k++) {
          const cx = k * cell + cell / 2;
          const cy = r * cell + cell / 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy - cell * 0.42);
          ctx.lineTo(cx + cell * 0.42, cy);
          ctx.lineTo(cx, cy + cell * 0.42);
          ctx.lineTo(cx - cell * 0.42, cy);
          ctx.closePath();
          ctx.stroke();
        }
      }
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = S * 0.022;
      ctx.strokeRect(S * 0.05, S * 0.05, S * 0.9, S * 0.9);
      ctx.globalAlpha = 1;
    }
  }

  // Pile tuft noise across both albedo and bump so rug looks plush & tactile
  const tufts = isMobile ? 1600 : 4200;
  for (let i = 0; i < tufts; i++) {
    const x = rand() * S;
    const y = rand() * S;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(40,28,16,0.05)";
    ctx.fillRect(x, y, 2, 2);
    const bv = i % 2 === 0 ? 162 : 92;
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 2);
  }

  return {
    map: toTex(c, 1, 1, true, isMobile),
    bumpMap: toTex(bc, 1, 1, false, isMobile),
  };
}

export function makeTvScreenTex(accentHex = "#2e9b3a", isMobile = false): THREE.CanvasTexture {
  const W = isMobile ? 256 : 512;
  const H = isMobile ? 144 : 288;
  const [c, ctx] = makeCanvas(W, H);
  // Warm cozy living-room screensaver with hills, sunset sky, clock and X5 Клуб badge
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#243b30");
  sky.addColorStop(0.55, "#42734d");
  sky.addColorStop(1, "#e8ba78");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Warm sun circle
  ctx.fillStyle = "rgba(255,232,175,0.85)";
  ctx.beginPath();
  ctx.arc(W * 0.72, H * 0.42, H * 0.17, 0, Math.PI * 2);
  ctx.fill();

  // Layered silhouettes of cozy hills
  ctx.fillStyle = "#2d5939";
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.quadraticCurveTo(W * 0.3, H * 0.56, W * 0.65, H * 0.78);
  ctx.quadraticCurveTo(W * 0.85, H * 0.88, W, H * 0.7);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // X5 Клуб pill badge (top-left)
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.roundRect(W * 0.06, H * 0.09, W * 0.25, H * 0.16, 12);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${Math.round(H * 0.095)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("X5 Клуб", W * 0.185, H * 0.205);

  // Cozy time & title
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff9ee";
  ctx.font = `bold ${Math.round(H * 0.2)}px sans-serif`;
  ctx.fillText("18:30", W * 0.065, H * 0.52);
  ctx.font = `600 ${Math.round(H * 0.08)}px sans-serif`;
  ctx.fillStyle = "rgba(255,248,236,0.9)";
  ctx.fillText("Уютный вечер дома", W * 0.065, H * 0.65);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function makeGalleryArtTex(idx: number, palette: [string, string, string]): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 320);
  const [c1, c2, c3] = palette;
  ctx.fillStyle = "#faf5eb";
  ctx.fillRect(0, 0, 256, 320);

  if (idx === 0) {
    // Botanical olive/monstera leaf print
    ctx.fillStyle = "#f2ebdc";
    ctx.fillRect(20, 20, 216, 280);
    ctx.strokeStyle = c1;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(128, 274);
    ctx.quadraticCurveTo(118, 165, 134, 62);
    ctx.stroke();
    ctx.fillStyle = c1;
    for (const [lx, ly, rx, ry, rot] of [
      [92, 198, 34, 16, -0.55],
      [164, 186, 34, 16, 0.5],
      [94, 140, 30, 14, -0.5],
      [164, 128, 30, 14, 0.48],
      [110, 88, 24, 12, -0.35],
      [152, 82, 22, 11, 0.4],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.arc(178, 232, 16, 0, Math.PI * 2);
    ctx.fill();
  } else if (idx === 1) {
    // Warm mid-century arch & sunset graphic
    ctx.fillStyle = "#f4ebdc";
    ctx.fillRect(20, 20, 216, 280);
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.arc(128, 142, 74, Math.PI, 0);
    ctx.lineTo(202, 268);
    ctx.lineTo(54, 268);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c3;
    ctx.beginPath();
    ctx.arc(146, 124, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.moveTo(54, 268);
    ctx.quadraticCurveTo(128, 192, 202, 268);
    ctx.closePath();
    ctx.fill();
  } else {
    // Minimalist X5 Добро graphic poster
    ctx.fillStyle = "#eef4ec";
    ctx.fillRect(20, 20, 216, 280);
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.arc(128, 134, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 52px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("X5", 128, 152);
    ctx.fillStyle = c2;
    ctx.fillRect(68, 216, 120, 8);
    ctx.fillStyle = "#2d4033";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("ДОМ ДОБРА", 128, 258);
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function makeClockFaceTex(accentHex = "#2e9b3a"): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#faf5ea";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#dfd4c0";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const major = i % 3 === 0;
    const r0 = major ? 82 : 92;
    const r1 = 104;
    ctx.strokeStyle = major ? accentHex : "#4f463c";
    ctx.lineWidth = major ? 6 : 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
    ctx.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* ============================================================================
 * 3. PROCEDURAL 3D HERO SOFAS (Alt models + Classic draped throw upgrade)
 * ========================================================================== */

function buildDrapedThrow(
  armX: number,
  armTopY: number,
  throwHex: string,
  accentHex: string,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const plaid = makePlaidThrowMaps(throwHex, "#f6f0e4", accentHex, isMobile);
  const throwMat = new THREE.MeshStandardMaterial({
    map: plaid.map,
    bumpMap: plaid.bumpMap,
    bumpScale: 0.02,
    roughness: 0.94,
    side: THREE.DoubleSide,
  });
  const pts = [
    new THREE.Vector3(armX - 0.32, armTopY - 0.22, 0.08),
    new THREE.Vector3(armX - 0.16, armTopY - 0.02, 0.06),
    new THREE.Vector3(armX + 0.03, armTopY + 0.03, 0.05),
    new THREE.Vector3(armX + 0.16, armTopY - 0.08, 0.06),
    new THREE.Vector3(armX + 0.19, armTopY - 0.34, 0.07),
    new THREE.Vector3(armX + 0.21, Math.max(0.14, armTopY - 0.52), 0.09),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const width = 0.5;
  const segU = isMobile ? 16 : 24;
  const segV = isMobile ? 8 : 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    const p = curve.getPoint(u);
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const zOff = (v - 0.5) * width;
      const fold = Math.sin(v * Math.PI * 5 + u * 2.4) * 0.011 * Math.sin(u * Math.PI);
      positions.push(p.x + fold, p.y + Math.abs(fold) * 0.35, p.z + zOff);
      uvs.push(u * 1.4, v);
    }
  }
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * (segV + 1) + iv;
      const b = a + 1;
      const c = (iu + 1) * (segV + 1) + iv;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const clothGeo = new THREE.BufferGeometry();
  clothGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  clothGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  clothGeo.setIndex(indices);
  clothGeo.computeVertexNormals();
  g.add(new THREE.Mesh(clothGeo, throwMat));

  const tasselMat = new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.95 });
  const endY = Math.max(0.11, armTopY - 0.55);
  for (let t = 0; t < 9; t++) {
    const zOff = -width * 0.44 + (t / 8) * width * 0.88;
    const tas = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.05, 5), tasselMat);
    tas.position.set(armX + 0.21, endY, 0.09 + zOff);
    g.add(tas);
  }
  return g;
}

export function buildClassicSofaThrowAddon(
  sofaHex: string,
  accentHex: string,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  g.name = "ClassicSofaAddon";
  // Draped woven plaid throw flush over Sofa_ArmR (x=1.04, top y=0.64) of X5_Sofa.glb
  g.add(buildDrapedThrow(1.04, 0.65, accentHex, sofaHex, isMobile));
  enableShadows(g, true, true);
  return g;
}

export function buildRoomSofa(
  style: "sofa_cloud" | "sofa_retro60",
  colorOpt: DecorColorOption,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const sofaHex = colorOpt.color;
  const accentHex = colorOpt.accent || "#2e9b3a";
  const woodHex = colorOpt.wood || "#b88a5a";

  const fMaps = makeFabricMaps(sofaHex, isMobile);
  const fabric = new THREE.MeshPhysicalMaterial({
    map: fMaps.map,
    bumpMap: fMaps.bumpMap,
    bumpScale: 0.02,
    roughness: 0.9,
    metalness: 0,
    sheen: style === "sofa_cloud" ? 0.52 : 0.38,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(sofaHex).lerp(new THREE.Color("#ffffff"), 0.32),
  });
  const wMaps = makeWoodGrainMaps(woodHex, isMobile);
  const wood = new THREE.MeshStandardMaterial({
    map: wMaps.map,
    bumpMap: wMaps.bumpMap,
    bumpScale: 0.01,
    roughness: 0.48,
  });
  const brass = makeBrassMat("#d4ae5c", 0.24);

  const W = 2.24;
  const D = 0.92;
  const segs = isMobile ? 4 : 6;

  if (style === "sofa_retro60") {
    // Sleek Mid-Century 60s Walnut Frame Sofa with splayed brass-tipped legs & tufted cushions
    const plinth = new THREE.Mesh(new RoundedBoxGeometry(W, 0.11, D, 3, 0.024), wood);
    plinth.position.set(0, 0.23, 0);
    g.add(plinth);
    for (const [lx, lz, rz, rx] of [
      [-W / 2 + 0.16, D / 2 - 0.14, 0.14, 0.08],
      [W / 2 - 0.16, D / 2 - 0.14, -0.14, 0.08],
      [-W / 2 + 0.16, -D / 2 + 0.14, 0.14, -0.08],
      [W / 2 - 0.16, -D / 2 + 0.14, -0.14, -0.08],
    ] as const) {
      const legG = new THREE.Group();
      legG.position.set(lx, 0.18, lz);
      legG.rotation.set(rx, 0, rz);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.017, 0.2, 12), wood);
      leg.position.y = -0.08;
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.016, 0.045, 12), brass);
      tip.position.y = -0.165;
      legG.add(leg, tip);
      g.add(legG);
    }
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.42, D - 0.04, segs, 0.055), fabric);
      arm.position.set(sx * (W / 2 - 0.08), 0.46, 0);
      const armTrim = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.06, D - 0.08, 2, 0.012), wood);
      armTrim.position.set(sx * (W / 2 + 0.005), 0.42, 0);
      g.add(arm, armTrim);
    }
    const back = new THREE.Mesh(new RoundedBoxGeometry(W - 0.08, 0.56, 0.18, segs, 0.065), fabric);
    back.position.set(0, 0.58, -D / 2 + 0.11);
    back.rotation.x = -0.1;
    g.add(back);
    for (const cx of [-0.47, 0.47]) {
      const seat = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.19, D - 0.18, segs, 0.065), fabric);
      seat.position.set(cx, 0.37, 0.06);
      g.add(seat);
    }
    const btnMat = new THREE.MeshStandardMaterial({ color: shiftHex(sofaHex, -0.08), roughness: 0.85 });
    for (const bx of [-0.66, -0.22, 0.22, 0.66]) {
      for (const by of [0.54, 0.7]) {
        const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), btnMat);
        tuft.scale.set(1, 1, 0.45);
        tuft.position.set(bx, by, -D / 2 + 0.21);
        g.add(tuft);
      }
    }
    const bolsterMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.88 });
    for (const sx of [-1, 1]) {
      const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.56, 18), bolsterMat);
      bol.rotation.x = Math.PI / 2;
      bol.position.set(sx * 0.84, 0.54, 0.04);
      g.add(bol);
    }
    g.add(buildDrapedThrow(W / 2 - 0.1, 0.68, accentHex, sofaHex, isMobile));
  } else {
    // Cloud Bouclé Sculptural Rounded Designer Sofa (d12 Hygge + d08 Stickerbook)
    for (const [lx, lz] of [
      [-W / 2 + 0.18, D / 2 - 0.16],
      [W / 2 - 0.18, D / 2 - 0.16],
      [-W / 2 + 0.18, -D / 2 + 0.16],
      [W / 2 - 0.18, -D / 2 + 0.16],
    ] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.11, 14), wood);
      leg.position.set(lx, 0.055, lz);
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.021, 0.032, 12), brass);
      ferrule.position.set(lx, 0.018, lz);
      g.add(leg, ferrule);
    }
    const baseY = 0.1;
    const base = new THREE.Mesh(new RoundedBoxGeometry(W, 0.19, D, segs, 0.07), fabric);
    base.position.set(0, baseY + 0.095, 0);
    g.add(base);
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.44, D - 0.04, segs, 0.115), fabric);
      arm.position.set(sx * (W / 2 - 0.14), baseY + 0.34, 0);
      g.add(arm);
    }
    const backShell = new THREE.Mesh(new RoundedBoxGeometry(W - 0.08, 0.56, 0.22, segs, 0.09), fabric);
    backShell.position.set(0, baseY + 0.48, -D / 2 + 0.12);
    g.add(backShell);
    const segW = (W - 0.58) / 3;
    for (let i = -1; i <= 1; i++) {
      const seat = new THREE.Mesh(new RoundedBoxGeometry(segW - 0.015, 0.2, D - 0.16, segs, 0.082), fabric);
      seat.position.set(i * segW, baseY + 0.26, 0.07);
      const backCush = new THREE.Mesh(new RoundedBoxGeometry(segW - 0.02, 0.42, 0.23, segs, 0.09), fabric);
      backCush.position.set(i * segW, baseY + 0.51, -D / 2 + 0.25);
      backCush.rotation.x = -0.16;
      g.add(seat, backCush);
    }
    g.add(buildDrapedThrow(W / 2 - 0.14, baseY + 0.58, accentHex, "#f7f3ea", isMobile));
  }

  // Accent pillows (square tailored cushion on mid-century retro60; round bouclé ball pillow on cloud!)
  const p1Mat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.9 });
  const p1 = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.34, 0.13, 4, 0.055), p1Mat);
  p1.position.set(-0.66, 0.62, -0.14);
  p1.rotation.set(-0.24, 0.32, 0.08);
  const p2Mat = new THREE.MeshStandardMaterial({ color: "#f6efe0", roughness: 0.92 });
  const p2 =
    style === "sofa_retro60"
      ? new THREE.Mesh(new RoundedBoxGeometry(0.33, 0.31, 0.12, 4, 0.048), p2Mat)
      : new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), p2Mat);
  if (style !== "sofa_retro60") p2.scale.set(1, 1, 0.58);
  p2.position.set(0.46, 0.61, -0.11);
  p2.rotation.set(-0.16, -0.24, 0.05);
  g.add(p1, p2);

  enableShadows(g, true, true);
  g.add(makeContactShadowPlane(W + 0.48, D + 0.48, 0.48));
  return g;
}

/* ============================================================================
 * 4. PROCEDURAL 3D POUFS & SCANDI ARMCHAIR
 * ========================================================================== */

export function buildRoomPouf(
  kind: "pouf_knit" | "pouf_velvet" | "pouf_beanbag" | "armchair",
  colorOpt: DecorColorOption,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const hex = colorOpt.color;
  const accentHex = colorOpt.accent || "#2e9b3a";
  const woodHex = colorOpt.wood || "#c49664";
  const wMaps = makeWoodGrainMaps(woodHex, isMobile);
  const wood = new THREE.MeshStandardMaterial({ map: wMaps.map, bumpMap: wMaps.bumpMap, bumpScale: 0.01, roughness: 0.46 });
  const brass = makeBrassMat("#d4ae5c", 0.24);

  if (kind === "armchair") {
    const fMaps = makeFabricMaps(hex, isMobile);
    const fab = new THREE.MeshPhysicalMaterial({
      map: fMaps.map,
      bumpMap: fMaps.bumpMap,
      bumpScale: 0.018,
      roughness: 0.9,
      sheen: 0.45,
    });
    const lumMaps = makeFabricMaps("#f6f1e6", isMobile);
    const lumbarFab = new THREE.MeshStandardMaterial({ map: lumMaps.map, bumpMap: lumMaps.bumpMap, bumpScale: 0.014, roughness: 0.92 });

    for (const sx of [-1, 1]) {
      const fLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.017, 0.56, 12), wood);
      fLeg.position.set(sx * 0.34, 0.28, 0.26);
      fLeg.rotation.x = -0.08;
      const bLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.017, 0.52, 12), wood);
      bLeg.position.set(sx * 0.34, 0.26, -0.26);
      bLeg.rotation.x = 0.14;
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.34, 0.54, 0.28),
        new THREE.Vector3(sx * 0.34, 0.565, 0.02),
        new THREE.Vector3(sx * 0.34, 0.51, -0.26),
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 14, 0.025, 10, false), wood);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8), wood);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(sx * 0.34, 0.29, 0);
      for (const lz of [0.27, -0.28]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.017, 0.04, 10), brass);
        cap.position.set(sx * 0.34, 0.02, lz);
        g.add(cap);
      }
      g.add(fLeg, bLeg, arm, rail);
    }
    const segs = isMobile ? 4 : 5;
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.16, 0.62, segs, 0.065), fab);
    seat.position.set(0, 0.36, 0.03);
    seat.rotation.x = -0.06;
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.48, 0.16, segs, 0.065), fab);
    back.position.set(0, 0.64, -0.24);
    back.rotation.x = -0.22;
    // Tone-on-tone small subtle buttons (NO creepy contrasting dot face!)
    const subtleBtnMat = new THREE.MeshStandardMaterial({ color: shiftHex(hex, -0.04), roughness: 0.88 });
    for (const bx of [-0.14, 0.14]) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), subtleBtnMat);
      btn.scale.set(1, 1, 0.35);
      btn.position.set(bx, 0.68, -0.155);
      g.add(btn);
    }
    const lumbar = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.22, 0.12, 4, 0.05), lumbarFab);
    lumbar.position.set(0, 0.52, -0.1);
    lumbar.rotation.x = -0.18;
    const pipe = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.008, 6, 22),
      new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.72 }),
    );
    pipe.scale.set(2.0, 1.0, 1);
    pipe.position.set(0, 0.52, -0.1);
    pipe.rotation.x = -0.18;
    g.add(seat, back, lumbar, pipe);
    g.add(makeContactShadowPlane(1.06, 1.02, 0.44));
  } else if (kind === "pouf_knit") {
    const knit = makeKnitMaps(hex, isMobile);
    const knitMat = new THREE.MeshPhysicalMaterial({
      map: knit.map,
      bumpMap: knit.bumpMap,
      bumpScale: 0.04,
      roughness: 0.96,
      sheen: 0.36,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, isMobile ? 22 : 30, 18), knitMat);
    body.scale.set(1.16, 0.68, 1.16);
    body.position.y = 0.26;
    g.add(body);
    const ribCount = isMobile ? 10 : 14;
    for (let i = 0; i < ribCount; i++) {
      const a = (i / ribCount) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.022, 6, 18), knitMat);
      rib.position.set(Math.cos(a) * 0.16, 0.26, Math.sin(a) * 0.16);
      rib.rotation.y = -a + Math.PI / 2;
      rib.scale.set(1, 0.94, 1);
      g.add(rib);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.055, 12), wood);
      foot.position.set(Math.cos(a) * 0.22, 0.028, Math.sin(a) * 0.22);
      g.add(foot);
    }
    g.add(makeContactShadowPlane(1.02, 1.02, 0.42));
  } else if (kind === "pouf_velvet") {
    const fMaps = makeFabricMaps(hex, isMobile);
    const velMat = new THREE.MeshPhysicalMaterial({
      map: fMaps.map,
      bumpMap: fMaps.bumpMap,
      bumpScale: 0.012,
      roughness: 0.84,
      sheen: 0.72,
      sheenColor: new THREE.Color(hex).lerp(new THREE.Color("#ffffff"), 0.38),
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.34, 0.065, 28), brass);
    plinth.position.y = 0.032;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.34, 24), velMat);
    core.position.y = 0.23;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), velMat);
    cap.scale.set(1, 0.22, 1);
    cap.position.y = 0.39;
    g.add(plinth, core, cap);
    const flutes = isMobile ? 14 : 18;
    for (let i = 0; i < flutes; i++) {
      const a = (i / flutes) * Math.PI * 2;
      const flute = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.28, 6, 10), velMat);
      flute.position.set(Math.cos(a) * 0.305, 0.23, Math.sin(a) * 0.305);
      g.add(flute);
    }
    g.add(makeContactShadowPlane(0.96, 0.96, 0.44));
  } else {
    // Beanbag lounger
    const fMaps = makeFabricMaps(hex, isMobile);
    const fab = new THREE.MeshStandardMaterial({ map: fMaps.map, bumpMap: fMaps.bumpMap, bumpScale: 0.018, roughness: 0.9 });
    const base = new THREE.Mesh(new THREE.SphereGeometry(0.41, 24, 18), fab);
    base.scale.set(1.08, 0.68, 1.15);
    base.position.set(0, 0.26, 0.05);
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 16), fab);
    back.scale.set(1.06, 1.05, 0.82);
    back.position.set(0, 0.47, -0.22);
    const ridgeMat = new THREE.MeshStandardMaterial({ color: shiftHex(hex, -0.1), roughness: 0.85 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const seam = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.01, 5, 16), ridgeMat);
      seam.position.set(Math.cos(a) * 0.15, 0.26, 0.05 + Math.sin(a) * 0.16);
      seam.rotation.y = -a + Math.PI / 2;
      g.add(seam);
    }
    const tag = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.032, 0.008),
      new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.75 }),
    );
    tag.position.set(0.36, 0.28, 0.24);
    tag.rotation.y = 0.7;
    g.add(base, back, tag);
    g.add(makeContactShadowPlane(1.14, 1.2, 0.46));
  }

  enableShadows(g, true, true);
  return g;
}

/* ============================================================================
 * 5. PROCEDURAL 3D RUGS (Fringed Rect / Braided Round / Organic Pebble)
 * ========================================================================== */

export function buildRoomRug(
  modelId: string,
  colorOpt: DecorColorOption | null,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const maps = makeRoomRugMaps(modelId, colorOpt, isMobile);
  const rugMat = new THREE.MeshPhysicalMaterial({
    map: maps.map,
    bumpMap: maps.bumpMap,
    bumpScale: 0.03,
    roughness: 0.96,
    sheen: 0.4,
    sheenRoughness: 0.85,
  });

  if (modelId === "jute_round") {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.68, 0.03, isMobile ? 36 : 52), rugMat);
    mesh.position.set(0, 0.015, 0.18);
    mesh.receiveShadow = true;
    g.add(mesh);
    const sh = makeContactShadowPlane(3.54, 3.54, 0.24);
    sh.position.set(0, 0.004, 0.18);
    g.add(sh);
  } else if (modelId === "rug_pebble") {
    const shape = new THREE.Shape();
    shape.moveTo(-1.72, -0.46);
    shape.bezierCurveTo(-1.86, 0.72, -0.84, 1.26, 0.24, 1.14);
    shape.bezierCurveTo(1.36, 1.0, 1.9, 0.55, 1.72, -0.42);
    shape.bezierCurveTo(1.52, -1.24, 0.46, -1.32, -0.58, -1.18);
    shape.bezierCurveTo(-1.42, -1.06, -1.62, -0.88, -1.72, -0.46);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.014,
      bevelSegments: isMobile ? 2 : 3,
    });
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + 1.88) / 3.76;
      uv[i * 2 + 1] = (pos.getZ(i) + 1.34) / 2.68;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geo, rugMat);
    mesh.position.set(0, 0.007, 0.18);
    mesh.receiveShadow = true;
    g.add(mesh);
    const sh = makeContactShadowPlane(3.92, 2.86, 0.22);
    sh.position.set(0, 0.004, 0.18);
    g.add(sh);
  } else {
    // Plush beveled rectangular rug with instanced yarn fringe tassels on short ends
    const W = 3.72;
    const D = 2.52;
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(W, 0.032, D, 2, 0.011), rugMat);
    mesh.position.set(0, 0.016, 0.18);
    mesh.receiveShadow = true;
    g.add(mesh);

    const fringeMat = new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.96 });
    const fringeGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.125, 5);
    fringeGeo.rotateZ(Math.PI / 2);
    const count = isMobile ? 20 : 30;
    const inst = new THREE.InstancedMesh(fringeGeo, fringeMat, count * 2);
    const m4 = new THREE.Matrix4();
    let idx = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const z = 0.18 - D / 2 + 0.07 + (i / (count - 1)) * (D - 0.14);
        m4.makeTranslation(side * (W / 2 + 0.062), 0.007, z);
        inst.setMatrixAt(idx++, m4);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
    const sh = makeContactShadowPlane(W + 0.34, D + 0.32, 0.22);
    sh.position.set(0, 0.004, 0.18);
    g.add(sh);
  }
  return g;
}

/* ============================================================================
 * 6. PROCEDURAL 3D FLOOR LAMPS (Classic Pleated / Tripod / Arc / Retro Mushroom)
 * ========================================================================== */

export function buildRoomFloorLamp(
  kind: "classic" | "tripod" | "arc" | "lamp_mushroom",
  colorOpt: DecorColorOption,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const hex = colorOpt.color;
  const accentHex = colorOpt.accent || "#2e9b3a";
  const woodHex = colorOpt.wood || "#b68452";
  const brass = makeBrassMat("#d4ae5c", 0.22);
  const wMaps = makeWoodGrainMaps(woodHex, isMobile);
  const wood = new THREE.MeshStandardMaterial({ map: wMaps.map, bumpMap: wMaps.bumpMap, bumpScale: 0.01, roughness: 0.48 });

  if (kind === "arc") {
    const trav = makeTravertineMaps("#f2eee6", isMobile);
    const marble = new THREE.MeshStandardMaterial({ map: trav.map, bumpMap: trav.bumpMap, bumpScale: 0.006, roughness: 0.34 });
    const metalMat =
      colorOpt.id === "matte_graphite"
        ? new THREE.MeshStandardMaterial({ color: 0x2e3236, metalness: 0.55, roughness: 0.36 })
        : colorOpt.id === "sage_enamel"
          ? new THREE.MeshStandardMaterial({ color: 0x5d8761, metalness: 0.25, roughness: 0.32 })
          : brass;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.22, 24), marble);
    base.position.y = 0.11;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.08, 16), brass);
    collar.position.y = 0.24;
    const arcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22, 0),
      new THREE.Vector3(0, 1.48, 0.02),
      new THREE.Vector3(0.18, 2.02, 0.12),
      new THREE.Vector3(0.56, 2.06, 0.24),
      new THREE.Vector3(0.76, 1.88, 0.3),
    ]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(arcCurve, 26, 0.015, 10, false), metalMat);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), metalMat);
    dome.position.set(0.76, 1.76, 0.3);
    const diffuser = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 18, 12),
      new THREE.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xffd68c, emissiveIntensity: 1.05, roughness: 0.3 }),
    );
    diffuser.scale.set(1, 0.45, 1);
    diffuser.position.set(0.76, 1.72, 0.3);
    g.add(base, collar, stem, dome, diffuser);
    g.add(makeContactShadowPlane(0.54, 0.54, 0.4));
  } else if (kind === "tripod") {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.35;
      const legCurve = new THREE.LineCurve3(
        new THREE.Vector3(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3),
        new THREE.Vector3(Math.cos(a) * 0.055, 1.38, Math.sin(a) * 0.055),
      );
      g.add(new THREE.Mesh(new THREE.TubeGeometry(legCurve, 2, 0.018, 10, false), wood));
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.016, 0.045, 10), brass);
      foot.position.set(Math.cos(a) * 0.295, 0.022, Math.sin(a) * 0.295);
      g.add(foot);
    }
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 18), brass);
    collar.position.y = 1.38;
    const shadeTex = makeLampshadeTex(hex, accentHex, isMobile);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.27, 0.34, 28, 1, true),
      new THREE.MeshStandardMaterial({
        map: shadeTex,
        emissive: 0xffcf82,
        emissiveIntensity: 0.48,
        roughness: 0.88,
        side: THREE.DoubleSide,
      }),
    );
    shade.position.y = 1.56;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff4cf }));
    bulb.position.y = 1.52;
    g.add(collar, shade, bulb);
    g.add(makeContactShadowPlane(0.72, 0.72, 0.38));
  } else if (kind === "lamp_mushroom") {
    // Retro 60s Sculpted Mushroom Floor Lamp (LatheGeometry glossy dome + fluted column + brass ring!)
    const domeMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      emissive: new THREE.Color(hex).lerp(new THREE.Color("#ffd07a"), 0.55),
      emissiveIntensity: 0.42,
      roughness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
      side: THREE.DoubleSide,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.055, 24), wood);
    base.position.y = 0.028;
    const ring1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.035, 22), brass);
    ring1.position.y = 0.068;
    // Gently tapered retro trumpet stem
    const stemPts = [
      new THREE.Vector2(0.08, 0.08),
      new THREE.Vector2(0.045, 0.35),
      new THREE.Vector2(0.032, 1.25),
      new THREE.Vector2(0.048, 1.48),
    ];
    const stem = new THREE.Mesh(new THREE.LatheGeometry(stemPts, 22), wood);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.07, 18), brass);
    neck.position.y = 1.51;
    // Iconic rounded 60s mushroom dome
    const domePts = [
      new THREE.Vector2(0.001, 1.84),
      new THREE.Vector2(0.14, 1.82),
      new THREE.Vector2(0.26, 1.74),
      new THREE.Vector2(0.32, 1.61),
      new THREE.Vector2(0.31, 1.51),
      new THREE.Vector2(0.28, 1.51),
    ];
    const dome = new THREE.Mesh(new THREE.LatheGeometry(domePts, 28), domeMat);
    const innerGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff0c4 }),
    );
    innerGlow.position.y = 1.55;
    g.add(base, ring1, stem, neck, dome, innerGlow);
    g.add(makeContactShadowPlane(0.6, 0.6, 0.42));
  } else {
    // Classic Turned Oak & Brass Lamp with 3D Pleated Scalloped Linen Shade & Pull Chain
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.045, 24), wood);
    base.position.y = 0.022;
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.032, 20), brass);
    baseRing.position.y = 0.055;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.025, 1.44, 14), wood);
    pole.position.y = 0.78;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 14), brass);
    neck.position.y = 1.54;
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.16, 5), brass);
    chain.position.set(0.068, 1.42, 0.05);
    const acorn = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), brass);
    acorn.position.set(0.068, 1.335, 0.05);

    const shadeTex = makeLampshadeTex(hex, accentHex, isMobile);
    const shadeMat = new THREE.MeshStandardMaterial({
      map: shadeTex,
      emissive: 0xffd084,
      emissiveIntensity: 0.45,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const segs = isMobile ? 36 : 56;
    const shadeGeo = new THREE.CylinderGeometry(0.18, 0.29, 0.36, segs, 1, true);
    const pos = shadeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const r = Math.hypot(vx, vz);
      const pleat = 1 + Math.sin(ang * 20) * 0.042;
      pos.setX(i, Math.cos(ang) * r * pleat);
      pos.setZ(i, Math.sin(ang) * r * pleat);
    }
    shadeGeo.computeVertexNormals();
    const shade = new THREE.Mesh(shadeGeo, shadeMat);
    shade.position.y = 1.66;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff4cf }));
    bulb.position.y = 1.6;
    g.add(base, baseRing, pole, neck, chain, acorn, shade, bulb);
    g.add(makeContactShadowPlane(0.56, 0.56, 0.4));
  }

  const glowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getWarmHaloTex(),
      color: 0xffd78c,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  glowSprite.scale.set(0.88, 0.88, 1);
  glowSprite.position.set(kind === "arc" ? 0.65 : 0, 1.62, -0.05);
  g.add(glowSprite);

  enableShadows(g, true, true);
  return g;
}

/* ============================================================================
 * 7. PROCEDURAL 3D COFFEE TABLES (4 Distinct Silhouettes + Hero Vignettes)
 * ========================================================================== */

export function buildRoomCoffeeTable(
  modelId: "tea_pie" | "fruit_basket" | "books_candle" | "table_chabudai",
  colorOpt: DecorColorOption,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const woodHex = colorOpt.wood || colorOpt.color || "#c48e57";
  const accentHex = colorOpt.accent || "#2e9b3a";
  const wMaps = makeWoodGrainMaps(woodHex, isMobile);
  const wood = new THREE.MeshStandardMaterial({ map: wMaps.map, bumpMap: wMaps.bumpMap, bumpScale: 0.011, roughness: 0.44 });
  const brass = makeBrassMat("#d4ae5c", 0.22);
  const trav = makeTravertineMaps(modelId === "books_candle" ? colorOpt.color : "#f4efe6", isMobile);
  const stone = new THREE.MeshStandardMaterial({ map: trav.map, bumpMap: trav.bumpMap, bumpScale: 0.008, roughness: 0.36 });

  let topY = 0.42;

  if (modelId === "fruit_basket") {
    // Fluted Drum Coffee Table with travertine top & brass plinth
    topY = 0.41;
    const baseMat =
      colorOpt.id === "fluted_sage"
        ? new THREE.MeshStandardMaterial({ color: 0x7c9c78, roughness: 0.55 })
        : wood;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.36, 22), baseMat);
    core.position.y = 0.18;
    g.add(core);
    const ribCount = isMobile ? 18 : 26;
    for (let i = 0; i < ribCount; i++) {
      const a = (i / ribCount) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.36, 7), baseMat);
      rib.position.set(Math.cos(a) * 0.33, 0.18, Math.sin(a) * 0.33);
      g.add(rib);
    }
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.36, 0.026, 28), brass);
    plinth.position.y = 0.013;
    const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.52, 0.048, 34), baseMat);
    topRim.position.y = 0.386;
    const topStone = new THREE.Mesh(new THREE.CylinderGeometry(0.495, 0.495, 0.016, 34), stone);
    topStone.position.y = 0.408;
    g.add(plinth, topRim, topStone);
    g.add(makeContactShadowPlane(1.16, 1.16, 0.44));
  } else if (modelId === "books_candle") {
    // Nested Pebble Pair (Travertine + Wood)
    topY = 0.42;
    const bigTop = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.44, 0.042, 32), stone);
    bigTop.scale.set(1.12, 1, 0.92);
    bigTop.position.set(-0.06, 0.4, -0.02);
    g.add(bigTop);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.39, 14), stone);
      leg.position.set(-0.06 + Math.cos(a) * 0.25, 0.195, -0.02 + Math.sin(a) * 0.22);
      g.add(leg);
    }
    const smallTop = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.31, 0.036, 28), wood);
    smallTop.position.set(0.38, 0.31, 0.24);
    const smallLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.3, 18), wood);
    smallLeg.position.set(0.38, 0.15, 0.24);
    const smallBrass = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.02, 18), brass);
    smallBrass.position.set(0.38, 0.01, 0.24);
    g.add(smallTop, smallLeg, smallBrass);
    g.add(makeContactShadowPlane(1.42, 1.22, 0.44));
  } else if (modelId === "table_chabudai") {
    // Low Japandi Slatted Timber Chabudai
    topY = 0.34;
    const top = new THREE.Mesh(new RoundedBoxGeometry(1.14, 0.048, 0.74, 4, 0.018), wood);
    top.position.y = 0.316;
    g.add(top);
    for (const [lx, lz] of [[-0.44, -0.25], [0.44, -0.25], [-0.44, 0.25], [0.44, 0.25]] as const) {
      const leg = new THREE.Mesh(new RoundedBoxGeometry(0.052, 0.31, 0.052, 2, 0.012), wood);
      leg.position.set(lx, 0.155, lz);
      g.add(leg);
    }
    for (let s = -3; s <= 3; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.018, 0.045), wood);
      slat.position.set(0, 0.11, s * 0.072);
      g.add(slat);
    }
    g.add(makeContactShadowPlane(1.36, 0.94, 0.46));
  } else {
    // Mid-Century Oval Table with lower shelf & brass-tipped splayed legs
    topY = 0.43;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.51, 0.038, 36), wood);
    top.scale.set(1.24, 1, 0.84);
    top.position.y = 0.41;
    const shelf = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.022, 28), wood);
    shelf.scale.set(1.2, 1, 0.78);
    shelf.position.y = 0.16;
    g.add(top, shelf);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const lx = Math.cos(a) * 0.44;
      const lz = Math.sin(a) * 0.29;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.015, 0.41, 12), wood);
      leg.position.set(lx, 0.205, lz);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.045, 12), brass);
      tip.position.set(lx, 0.022, lz);
      g.add(leg, tip);
    }
    const mag = new THREE.Mesh(
      new RoundedBoxGeometry(0.28, 0.025, 0.21, 2, 0.005),
      new THREE.MeshStandardMaterial({ map: makeBookCoverTex("ДОМ X5", "#eef6ee", accentHex), roughness: 0.55 }),
    );
    mag.position.set(0.04, 0.185, 0.02);
    mag.rotation.y = 0.22;
    g.add(mag);
    g.add(makeContactShadowPlane(1.42, 1.02, 0.44));
  }

  // Tabletop Vignette
  const props = new THREE.Group();
  props.position.y = topY;

  if (modelId === "tea_pie" || modelId === "table_chabudai") {
    const mat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.23, 0.008, 24),
      new THREE.MeshStandardMaterial({ color: 0xd9be93, roughness: 0.9 }),
    );
    mat.position.set(0.14, 0.004, 0.05);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.155, 0.02, 24),
      new THREE.MeshStandardMaterial({ color: 0xfbf8f2, roughness: 0.2 }),
    );
    plate.position.set(0.14, 0.014, 0.05);
    const pieTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155, 0.164, 0.066, 26),
      [
        new THREE.MeshStandardMaterial({ color: 0xd68c3e, roughness: 0.75 }),
        new THREE.MeshStandardMaterial({ map: getPieTopTex(), roughness: 0.48 }),
        new THREE.MeshStandardMaterial({ color: 0xc88034, roughness: 0.8 }),
      ],
    );
    pieTop.position.set(0.14, 0.053, 0.05);
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x35963e, roughness: 0.42 });
    for (const [dx, dz, rot] of [[-0.022, 0.01, -0.4], [0.022, -0.006, 0.45]] as const) {
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), mintMat);
      lf.scale.set(1.3, 0.25, 0.72);
      lf.position.set(0.14 + dx, 0.092, 0.05 + dz);
      lf.rotation.y = rot;
      props.add(lf);
    }
    props.add(mat, plate, pieTop);

    const ceramicMat = new THREE.MeshStandardMaterial({
      map: makeCeramicSpeckleTex("#f7f2e7", accentHex),
      roughness: 0.18,
    });
    const potPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.074, 0),
      new THREE.Vector2(0.108, 0.05),
      new THREE.Vector2(0.102, 0.115),
      new THREE.Vector2(0.064, 0.15),
      new THREE.Vector2(0, 0.174),
    ];
    const teapot = new THREE.Group();
    teapot.position.set(-0.2, 0, -0.08);
    teapot.rotation.y = 0.55;
    const body = new THREE.Mesh(new THREE.LatheGeometry(potPts, 20), ceramicMat);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), wood);
    knob.position.y = 0.184;
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.088, 0.055, 0),
      new THREE.Vector3(0.145, 0.095, 0),
      new THREE.Vector3(0.172, 0.155, 0),
    ]);
    const spout = new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 10, 0.015, 8, false), ceramicMat);
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.074, 0.135, 0),
      new THREE.Vector3(-0.142, 0.118, 0),
      new THREE.Vector3(-0.138, 0.055, 0),
      new THREE.Vector3(-0.086, 0.04, 0),
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 12, 0.011, 8, false), ceramicMat);
    teapot.add(body, knob, spout, handle);
    props.add(teapot);

    for (const [cx, cz] of [[-0.22, 0.15], [-0.04, 0.2]] as const) {
      const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.046, 0.01, 16), ceramicMat);
      saucer.position.set(cx, 0.005, cz);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.033, 0.056, 16), ceramicMat);
      cup.position.set(cx, 0.035, cz);
      const tea = new THREE.Mesh(new THREE.CircleGeometry(0.037, 14), new THREE.MeshStandardMaterial({ color: 0xb66e26, roughness: 0.12 }));
      tea.rotation.x = -Math.PI / 2;
      tea.position.set(cx, 0.06, cz);
      props.add(saucer, cup, tea);
    }
  } else if (modelId === "fruit_basket") {
    const bowlMat = new THREE.MeshStandardMaterial({
      map: makeCeramicSpeckleTex("#f5efe4", accentHex),
      roughness: 0.26,
      side: THREE.DoubleSide,
    });
    const bowlPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.11, 0),
      new THREE.Vector2(0.21, 0.06),
      new THREE.Vector2(0.245, 0.14),
      new THREE.Vector2(0.23, 0.145),
      new THREE.Vector2(0.18, 0.06),
      new THREE.Vector2(0, 0.02),
    ];
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 24), bowlMat);
    bowl.position.set(-0.04, 0, -0.02);
    props.add(bowl);
    const fruits: Array<[number, number, number, number, number]> = [
      [-0.12, 0.115, 0.04, 0.054, 0x3da844],
      [0.04, 0.12, 0.06, 0.052, 0xe04838],
      [-0.03, 0.125, -0.08, 0.05, 0xf29632],
      [0.09, 0.11, -0.05, 0.048, 0x8cc94a],
      [-0.14, 0.11, -0.07, 0.047, 0xf5bd36],
      [-0.04, 0.175, -0.01, 0.052, 0xe64a3b],
    ];
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c3c22, roughness: 0.8 });
    for (const [fx, fy, fz, r, col] of fruits) {
      const fr = new THREE.Mesh(
        new THREE.SphereGeometry(r, 14, 12),
        new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.24, clearcoat: 0.5 }),
      );
      fr.scale.set(1.04, 0.94, 1.04);
      fr.position.set(fx, fy, fz);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.028, 5), stemMat);
      st.position.set(fx, fy + r * 0.9, fz);
      props.add(fr, st);
    }
    const book = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.026, 0.18, 2, 0.005),
      new THREE.MeshStandardMaterial({ map: makeBookCoverTex("СВЕЖЕСТЬ", "#eef5ec", accentHex), roughness: 0.52 }),
    );
    book.position.set(0.24, 0.013, 0.13);
    book.rotation.y = -0.35;
    props.add(book);
  } else {
    const b1 = new THREE.Mesh(
      new RoundedBoxGeometry(0.32, 0.032, 0.24, 2, 0.005),
      new THREE.MeshStandardMaterial({ map: makeBookCoverTex("ИНТЕРЬЕР X5", "#e8f2e8", accentHex), roughness: 0.52 }),
    );
    b1.position.set(-0.14, 0.016, 0.06);
    b1.rotation.y = 0.18;
    const b2 = new THREE.Mesh(
      new RoundedBoxGeometry(0.26, 0.026, 0.19, 2, 0.005),
      new THREE.MeshStandardMaterial({ map: makeBookCoverTex("УЮТ", "#f6ebdb", "#d9824c"), roughness: 0.55 }),
    );
    b2.position.set(-0.13, 0.045, 0.05);
    b2.rotation.y = -0.08;
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.014, 22), brass);
    tray.position.set(0.19, 0.007, -0.02);
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.048, 0.095, 18),
      new THREE.MeshStandardMaterial({ color: 0xc97b36, roughness: 0.22, transparent: true, opacity: 0.78 }),
    );
    jar.position.set(0.16, 0.06, -0.02);
    const wax = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.065, 14),
      new THREE.MeshStandardMaterial({ color: 0xfbf4e4, emissive: 0xffb85c, emissiveIntensity: 0.35, roughness: 0.55 }),
    );
    wax.position.set(0.16, 0.052, -0.02);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.042, 10), new THREE.MeshBasicMaterial({ color: 0xffe49e }));
    flame.position.set(0.16, 0.118, -0.02);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getWarmHaloTex(),
        color: 0xffcf7a,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.scale.set(0.22, 0.22, 1);
    halo.position.set(0.16, 0.125, -0.02);
    const vasePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.042, 0),
      new THREE.Vector2(0.06, 0.065),
      new THREE.Vector2(0.028, 0.14),
      new THREE.Vector2(0.032, 0.16),
    ];
    const vase = new THREE.Mesh(
      new THREE.LatheGeometry(vasePts, 18),
      new THREE.MeshStandardMaterial({ map: makeCeramicSpeckleTex("#f4eee4", accentHex), roughness: 0.3 }),
    );
    vase.position.set(0.25, 0.014, -0.06);
    props.add(b1, b2, tray, jar, wax, flame, halo, vase);
  }

  g.add(props);
  enableShadows(g, true, true);
  return g;
}

/* ============================================================================
 * 8. PROCEDURAL 3D CURTAINS (Sculpted Drapes + Voile / Roman Shade / Wood Blinds)
 * ========================================================================== */

export function buildRoomCurtains(
  modelId: "linen_cream" | "curtains_roman" | "blinds",
  colorOpt: DecorColorOption,
  roomD: number,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const hex = colorOpt.color;
  const accentHex = colorOpt.accent || "#7a9c74";
  const brass = makeBrassMat("#d4ae5c", 0.24);
  const winW = 2.86;
  const winH = 2.2;
  const winY = 2.12;
  const wallZ = -roomD / 2 + 0.16;

  if (modelId === "blinds") {
    const wMaps = makeWoodGrainMaps(hex, isMobile);
    const blindWood = new THREE.MeshStandardMaterial({ map: wMaps.map, bumpMap: wMaps.bumpMap, bumpScale: 0.01, roughness: 0.46 });
    const pelmet = new THREE.Mesh(new RoundedBoxGeometry(winW + 0.14, 0.09, 0.12, 3, 0.014), blindWood);
    pelmet.position.set(0, winY + winH / 2 - 0.01, wallZ + 0.06);
    g.add(pelmet);
    const slatCount = 17;
    for (let s = 0; s < slatCount; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(winW - 0.02, 0.038, 0.008), blindWood);
      slat.position.set(0, winY + winH / 2 - 0.12 - s * 0.122, wallZ + 0.05);
      slat.rotation.x = 0.24;
      g.add(slat);
    }
    const tapeMat = new THREE.MeshStandardMaterial({ color: shiftHex(hex, -0.22), roughness: 0.9 });
    for (const tx of [-0.88, 0.88]) {
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.02, winH - 0.1, 0.014), tapeMat);
      tape.position.set(tx, winY - 0.02, wallZ + 0.058);
      g.add(tape);
    }
  } else if (modelId === "curtains_roman") {
    // Sculpted layered Roman fabric shade + wooden dowel hem + X5 contrast border + pull cord!
    const fMaps = makeFabricMaps(hex, isMobile);
    const fabMat = new THREE.MeshStandardMaterial({
      map: fMaps.map,
      bumpMap: fMaps.bumpMap,
      bumpScale: 0.02,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.8 });
    const topY = winY + winH / 2 + 0.08;
    const shadeW = winW + 0.16;
    const headrail = new THREE.Mesh(new RoundedBoxGeometry(shadeW + 0.06, 0.065, 0.1, 2, 0.012), brass);
    headrail.position.set(0, topY, wallZ + 0.06);
    g.add(headrail);

    // 5 soft cascading Roman fabric folds covering upper ~42% of window (keeps sunlit view open!)
    const foldCount = 5;
    for (let i = 0; i < foldCount; i++) {
      const y = topY - 0.12 - i * 0.175;
      const foldGeo = new THREE.PlaneGeometry(shadeW, 0.21, 6, 8);
      const fp = foldGeo.attributes.position;
      for (let k = 0; k < fp.count; k++) {
        const py = fp.getY(k); // -0.105..+0.105
        const bulge = Math.cos((py / 0.105) * Math.PI * 0.5) * 0.032;
        fp.setZ(k, bulge);
      }
      foldGeo.computeVertexNormals();
      const fold = new THREE.Mesh(foldGeo, fabMat);
      fold.position.set(0, y, wallZ + 0.075 + i * 0.005);
      g.add(fold);
    }
    // Contrast decorative ribbon + brass pull bead chain on right edge
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(shadeW, 0.042, 0.012), trimMat);
    ribbon.position.set(0, topY - 0.12 - (foldCount - 1) * 0.175 - 0.065, wallZ + 0.11);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.35, 6), brass);
    cord.position.set(shadeW / 2 - 0.06, topY - 0.72, wallZ + 0.09);
    const pull = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), brass);
    pull.position.set(shadeW / 2 - 0.06, topY - 1.4, wallZ + 0.09);
    g.add(ribbon, cord, pull);
  } else {
    // Sculpted Multi-Wave Pinched Linen Drapery + Airy White Sheer Voile + Brass Rod + Soft Tiebacks!
    const rodY = 3.42;
    const rodW = winW + 1.24;
    const rodZ = wallZ + 0.14;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, rodW, 14), brass);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, rodY, rodZ);
    g.add(rod);
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), brass);
      fin.position.set(sx * (rodW / 2 + 0.02), rodY, rodZ);
      const brk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.18, 8), brass);
      brk.rotation.x = Math.PI / 2;
      brk.position.set(sx * (rodW / 2 - 0.14), rodY, rodZ - 0.09);
      g.add(fin, brk);
    }

    // Translucent sheer white voile inner panels tucked cleanly behind outer drapes (zero z-clip!)
    const voileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
      roughness: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const sx of [-1, 1]) {
      const vGeo = new THREE.PlaneGeometry(0.58, rodY - 0.08, 12, 8);
      const vp = vGeo.attributes.position;
      for (let i = 0; i < vp.count; i++) {
        vp.setZ(i, Math.sin(vp.getX(i) * 24) * 0.018);
      }
      vGeo.computeVertexNormals();
      const voile = new THREE.Mesh(vGeo, voileMat);
      voile.position.set(sx * 0.96, rodY / 2, rodZ - 0.09);
      g.add(voile);
    }

    const fMaps = makeFabricMaps(hex, isMobile);
    const curtainMat = new THREE.MeshPhysicalMaterial({
      map: fMaps.map,
      bumpMap: fMaps.bumpMap,
      bumpScale: 0.022,
      roughness: 0.92,
      sheen: 0.32,
      side: THREE.DoubleSide,
    });
    const tieMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.72 });

    const panelW = 0.76;
    const panelH = rodY - 0.04; // hangs cleanly down to y = 0.02 (zero floor gap!)
    const segX = isMobile ? 16 : 24;
    const segY = isMobile ? 18 : 26;
    for (const sx of [-1, 1]) {
      const pGeo = new THREE.PlaneGeometry(panelW, panelH, segX, segY);
      const pp = pGeo.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i);
        const y = pp.getY(i);
        const yn = (y + panelH / 2) / panelH;
        const pinch = 1 - 0.3 * Math.exp(-Math.pow((yn - 0.38) / 0.16, 2));
        const sway = sx * (1 - pinch) * 0.16;
        const nx = x * pinch + sway;
        const wave = Math.sin((x / panelW) * Math.PI * 8) * (0.052 * (0.65 + 0.35 * (1 - yn)));
        pp.setXYZ(i, nx, y, wave);
      }
      pGeo.computeVertexNormals();
      const drape = new THREE.Mesh(pGeo, curtainMat);
      const panelX = sx * (winW / 2 + 0.16);
      drape.position.set(panelX, panelH / 2 + 0.02, rodZ);
      g.add(drape);

      // Brass curtain rings
      for (let r = 0; r < 5; r++) {
        const rx = panelX - panelW * 0.4 + (r / 4) * panelW * 0.8;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 6, 14), brass);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(rx, rodY, rodZ);
        g.add(ring);
      }

      // Soft sculptural fabric tieback band + hanging tassel (replaces old brown beads!)
      const tieY = panelH * 0.38 + 0.02;
      const tieX = panelX + sx * 0.05;
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.014, 8, 22), tieMat);
      tie.scale.set(1.18, 1, 0.44);
      tie.rotation.x = Math.PI / 2;
      tie.position.set(tieX, tieY, rodZ);
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.1, 8), tieMat);
      tassel.position.set(tieX - sx * 0.19, tieY - 0.065, rodZ + 0.04);
      g.add(tie, tassel);
    }
  }

  enableShadows(g, true, true);
  return g;
}

/* ============================================================================
 * 9. PROCEDURAL 3D CHANDELIERS (Upgraded Milk Pendant / Rattan / Sputnik / Ring)
 * ========================================================================== */

export function buildRoomChandelier(
  kind: "bulb" | "rattan" | "sputnik" | "ring_led",
  colorOpt: DecorColorOption | null,
  isMobile: boolean,
): THREE.Group {
  const g = new THREE.Group();
  const hex = colorOpt?.color || "#d4ae5c";
  const accentHex = colorOpt?.accent || "#d4ae5c";
  const brass = makeBrassMat("#d4ae5c", 0.22);
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2d3134, metalness: 0.65, roughness: 0.36 });

  const medallion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.24, 0.02, 26),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.78 }),
  );
  medallion.position.y = -0.01;
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.042, 20), kind === "bulb" && colorOpt?.id === "graphite_milk" ? darkMetal : brass);
  canopy.position.y = -0.032;
  g.add(medallion, canopy);

  if (kind === "rattan") {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 8), darkMetal);
    cord.position.y = -0.32;
    const rMaps = makeWoodGrainMaps(hex, isMobile);
    const rattanMat = new THREE.MeshStandardMaterial({ map: rMaps.map, bumpMap: rMaps.bumpMap, bumpScale: 0.016, roughness: 0.68 });
    const lanternY = -0.76;
    const ribs = isMobile ? 14 : 20;
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2;
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.1, lanternY + 0.22, Math.sin(a) * 0.1),
        new THREE.Vector3(Math.cos(a) * 0.34, lanternY + 0.11, Math.sin(a) * 0.34),
        new THREE.Vector3(Math.cos(a) * 0.43, lanternY - 0.04, Math.sin(a) * 0.43),
        new THREE.Vector3(Math.cos(a) * 0.41, lanternY - 0.14, Math.sin(a) * 0.41),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 10, 0.009, 5, false), rattanMat));
    }
    for (const [ry, rad] of [[lanternY + 0.21, 0.11], [lanternY + 0.1, 0.345], [lanternY - 0.03, 0.425], [lanternY - 0.135, 0.41]] as const) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.011, 6, 28), rattanMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = ry;
      g.add(hoop);
    }
    const innerDiff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.18, 0.23, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xfff5e0, emissive: 0xffc66e, emissiveIntensity: 0.72, roughness: 0.85, side: THREE.DoubleSide }),
    );
    innerDiff.position.y = lanternY + 0.02;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff2c6 }));
    bulb.position.y = lanternY - 0.04;
    g.add(cord, innerDiff, bulb);
  } else if (kind === "sputnik") {
    const armMat =
      colorOpt?.id === "sputnik_black"
        ? darkMetal
        : colorOpt?.id === "sputnik_copper"
          ? makeBrassMat("#c77d56", 0.26)
          : brass;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 10), armMat);
    stem.position.y = -0.33;
    const centerY = -0.66;
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 14), armMat);
    hub.position.y = centerY;
    const globeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe4ad, emissiveIntensity: 1.0, roughness: 0.22 });
    g.add(stem, hub);
    const armDirs: Array<[number, number, number, number]> = [
      [0, 0.25, 0.42, 0.07],
      [0.62, -0.18, 0.45, 0.07],
      [1.25, 0.22, 0.38, 0.064],
      [1.88, -0.12, 0.44, 0.07],
      [2.51, 0.26, 0.4, 0.066],
      [3.14, -0.2, 0.43, 0.07],
      [3.77, 0.18, 0.38, 0.064],
      [4.4, -0.16, 0.45, 0.07],
      [5.03, 0.24, 0.4, 0.066],
      [5.66, -0.14, 0.43, 0.07],
    ];
    for (const [ang, elev, len, rad] of armDirs) {
      const dir = new THREE.Vector3(Math.cos(ang), elev, Math.sin(ang)).normalize();
      const end = dir.clone().multiplyScalar(len);
      const rodCurve = new THREE.LineCurve3(new THREE.Vector3(0, centerY, 0), new THREE.Vector3(end.x, centerY + end.y, end.z));
      const rod = new THREE.Mesh(new THREE.TubeGeometry(rodCurve, 2, 0.008, 6, false), armMat);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(rad, 14, 12), globeMat);
      globe.position.set(end.x, centerY + end.y, end.z);
      g.add(rod, globe);
    }
  } else if (kind === "ring_led") {
    const outerMat1 = colorOpt?.id === "ring_white" ? new THREE.MeshStandardMaterial({ color: 0xeef2ec, roughness: 0.35 }) : makeBrassMat(accentHex, 0.22);
    const outerMat2 = colorOpt?.id === "ring_gold" ? makeBrassMat("#dfc074", 0.22) : colorOpt?.id === "ring_white" ? new THREE.MeshStandardMaterial({ color: 0x6a9966, roughness: 0.4 }) : darkMetal;
    const ledMat = new THREE.MeshStandardMaterial({ color: 0xfff8eb, emissive: 0xffe4ae, emissiveIntensity: 1.15, roughness: 0.2 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x454a47, metalness: 0.8, roughness: 0.3 });

    const ring1 = new THREE.Group();
    ring1.position.set(0, -0.58, 0);
    ring1.rotation.z = 0.07;
    const outer1 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.018, 12, 44), outerMat1);
    outer1.rotation.x = Math.PI / 2;
    const glow1 = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.01, 8, 44), ledMat);
    glow1.rotation.x = Math.PI / 2;
    glow1.position.y = -0.012;
    ring1.add(outer1, glow1);

    const ring2 = new THREE.Group();
    ring2.position.set(0.06, -0.78, 0.03);
    ring2.rotation.z = -0.09;
    const outer2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.016, 12, 36), outerMat2);
    outer2.rotation.x = Math.PI / 2;
    const glow2 = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.009, 8, 36), ledMat);
    glow2.rotation.x = Math.PI / 2;
    glow2.position.y = -0.01;
    ring2.add(outer2, glow2);

    g.add(ring1, ring2);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const wCurve = new THREE.LineCurve3(
        new THREE.Vector3(Math.cos(a) * 0.06, -0.05, Math.sin(a) * 0.06),
        new THREE.Vector3(Math.cos(a) * 0.45, -0.58, Math.sin(a) * 0.45),
      );
      g.add(new THREE.Mesh(new THREE.TubeGeometry(wCurve, 2, 0.0028, 5, false), wireMat));
    }
  } else {
    // Upgraded starter milk-glass ribbed pendant (P1.4): brass/graphite hardware + fluted opal dome + warm filament!
    const hwMat = colorOpt?.id === "graphite_milk" ? darkMetal : brass;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.64, 8), darkMetal);
    cord.position.y = -0.34;
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.09, 14), hwMat);
    socket.position.y = -0.68;
    const shadePts = [
      new THREE.Vector2(0.044, -0.71),
      new THREE.Vector2(0.14, -0.74),
      new THREE.Vector2(0.22, -0.82),
      new THREE.Vector2(0.23, -0.88),
      new THREE.Vector2(0.2, -0.88),
    ];
    const opalMat = new THREE.MeshStandardMaterial({
      color: 0xfff8ea,
      emissive: 0xffd58a,
      emissiveIntensity: 0.72,
      roughness: 0.32,
      side: THREE.DoubleSide,
    });
    const shade = new THREE.Mesh(new THREE.LatheGeometry(shadePts, 24), opalMat);
    const filament = new THREE.Mesh(
      new THREE.SphereGeometry(0.056, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff1bf }),
    );
    filament.position.y = -0.83;
    g.add(cord, socket, shade, filament);
  }
  return g;
}

/* ============================================================================
 * 10. BOOKSHELF ENRICHMENT (UPGRADE_PLAN P0.2) + WINDOW SILL PROPS (P2.1)
 * ========================================================================== */

export function enrichBookshelfGroup(shelfRoot: THREE.Object3D, oakTex: THREE.Texture): THREE.Group {
  const addon = new THREE.Group();
  addon.name = "BookshelfEnrichAddon";
  const rand = mulberry32(2026);
  const bookColors = [0x2e9b3a, 0xd4784a, 0xe6b54a, 0x5c8096, 0x9c4d5e, 0x7ca072, 0xe8dfd0, 0xc95b48];
  const basketMat = new THREE.MeshStandardMaterial({ color: 0xd3b283, roughness: 0.9 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x6b4b2c, roughness: 0.7 });

  // Measure bounding box of refShelf so props sit flush on actual shelf planks!
  shelfRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(shelfRoot);
  const minX = Number.isFinite(box.min.x) ? box.min.x : -0.78;
  const maxX = Number.isFinite(box.max.x) ? box.max.x : 0.78;
  const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
  const maxY = Number.isFinite(box.max.y) ? box.max.y : 1.66;
  const midZ = Number.isFinite(box.min.z) ? (box.min.z + box.max.z) * 0.5 : 0;
  const w = Math.max(1.2, maxX - minX);
  const h = Math.max(1.4, maxY - minY);

  // 2 woven storage baskets in the bottom bays
  for (const bx of [minX + w * 0.26, minX + w * 0.74]) {
    const bsk = new THREE.Mesh(new RoundedBoxGeometry(w * 0.39, h * 0.17, 0.28, 3, 0.025), basketMat);
    bsk.position.set(bx, minY + h * 0.125, midZ + 0.03);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.02), handleMat);
    slot.position.set(bx, minY + h * 0.16, midZ + 0.175);
    addon.add(bsk, slot);
  }

  // 20 varied upright & slightly tilted books across upper 3 shelves
  const shelfRows: Array<{ y: number; xStart: number; count: number }> = [
    { y: minY + h * 0.305, xStart: minX + w * 0.56, count: 6 },
    { y: minY + h * 0.535, xStart: minX + w * 0.09, count: 7 },
    { y: minY + h * 0.765, xStart: minX + w * 0.12, count: 7 },
  ];
  for (const row of shelfRows) {
    let cursor = row.xStart;
    for (let i = 0; i < row.count; i++) {
      const bw = 0.034 + rand() * 0.024;
      const bh = 0.2 + rand() * 0.095;
      const bd = 0.17 + rand() * 0.05;
      const col = bookColors[Math.floor(rand() * bookColors.length)];
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 });
      const book = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, bd, 2, 0.004), mat);
      const tilt = i === row.count - 1 && rand() > 0.35 ? -0.22 : 0;
      book.position.set(cursor + bw * 0.5 + (tilt ? 0.03 : 0), row.y + bh * 0.5, midZ + 0.02);
      book.rotation.z = tilt;
      addon.add(book);
      cursor += bw + 0.007;
    }
  }

  // Ceramic speckled bud vase + mini framed art on middle right bay
  const vasePts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.05, 0),
    new THREE.Vector2(0.072, 0.08),
    new THREE.Vector2(0.036, 0.17),
    new THREE.Vector2(0.042, 0.195),
  ];
  const vase = new THREE.Mesh(
    new THREE.LatheGeometry(vasePts, 16),
    new THREE.MeshStandardMaterial({ map: makeCeramicSpeckleTex("#f4eee2", "#2e9b3a"), roughness: 0.28 }),
  );
  vase.position.set(minX + w * 0.74, minY + h * 0.535, midZ + 0.02);
  const frameMat = new THREE.MeshStandardMaterial({ map: oakTex, color: 0xd9be9e, roughness: 0.5 });
  const miniFrame = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.24, 0.024, 2, 0.005), frameMat);
  miniFrame.position.set(minX + w * 0.62, minY + h * 0.84, midZ + 0.02);
  miniFrame.rotation.y = -0.18;
  const miniArt = new THREE.Mesh(
    new THREE.PlaneGeometry(0.15, 0.2),
    new THREE.MeshStandardMaterial({ map: makeGalleryArtTex(0, ["#2e9b3a", "#cf7a5b", "#e6b84c"]), roughness: 0.45 }),
  );
  miniArt.position.set(minX + w * 0.62 - 0.004, minY + h * 0.84, midZ + 0.034);
  miniArt.rotation.y = -0.18;
  addon.add(vase, miniFrame, miniArt);

  // Trailing ivy cascading gracefully over top right corner (y = maxY)
  const potMat = new THREE.MeshStandardMaterial({ color: 0xc97352, roughness: 0.65 });
  const topPot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.054, 0.11, 14), potMat);
  topPot.position.set(maxX - 0.18, maxY + 0.055, midZ + 0.04);
  addon.add(topPot);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f8f47, roughness: 0.48, side: THREE.DoubleSide });
  for (let i = 0; i < 8; i++) {
    const lf = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), leafMat);
    lf.scale.set(1.2, 0.22, 0.8);
    const drop = i * 0.068;
    lf.position.set(maxX - 0.14 + Math.sin(i * 1.4) * 0.055, maxY + 0.08 - drop, midZ + 0.12 + (i % 2) * 0.02);
    lf.rotation.set(0.4, i * 0.7, 0.3);
    addon.add(lf);
  }

  enableShadows(addon, true, true);
  return addon;
}

export function buildWindowSillProps(roomD: number): THREE.Group {
  const g = new THREE.Group();
  const sillY = 1.08;
  const z = -roomD / 2 + 0.21;
  // Terracotta mini succulent pot on left sill
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.048, 0.095, 14),
    new THREE.MeshStandardMaterial({ color: 0xd47d50, roughness: 0.65 }),
  );
  pot.position.set(-0.88, sillY + 0.048, z);
  const sucMat = new THREE.MeshStandardMaterial({ color: 0x4ca652, roughness: 0.5 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), sucMat);
    petal.scale.set(1.25, 0.5, 0.72);
    petal.position.set(-0.88 + Math.cos(a) * 0.028, sillY + 0.102, z + Math.sin(a) * 0.028);
    petal.rotation.y = -a;
    g.add(petal);
  }
  // Ceramic X5 mug on right sill
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.037, 0.08, 14),
    new THREE.MeshStandardMaterial({ map: makeCeramicSpeckleTex("#f7f2e8", "#2e9b3a"), roughness: 0.24 }),
  );
  mug.position.set(0.84, sillY + 0.04, z);
  g.add(pot, mug);
  enableShadows(g, true, true);
  return g;
}

export function makeSunGoboTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = "rgba(255,244,210,0.82)";
  const pad = 26;
  const gap = 14;
  const paneW = (256 - pad * 2 - gap) / 2;
  const paneH = (256 - pad * 2 - gap) / 2;
  for (let r = 0; r < 2; r++) {
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      ctx.roundRect(pad + k * (paneW + gap), pad + r * (paneH + gap), paneW, paneH, 10);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}
