import { apiClient } from "../core/transport";
import { playSfx } from "../core/sound";
const byId = <T extends HTMLElement = any>(id: string): T => document.getElementById(id) as T;
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { initX5Shell } from "../game/shell";
import { safeStorageGet, safeStorageSet } from "../game/safeStorage";
import { createSafeWebGLRenderer, mountWebGLFallback } from "../game/webglFallback";
import {
  applyWardrobeToRig,
  applyBathroomPose,
  applyWalkArmPose,
  setBathWearablesHidden,
  resetHeadPose,
  prepareMascotRig,
  projectWorldPointToScreen,
} from "../game/wardrobe";

const wrap = byId("scene-wrap");
const speechEl = byId("speech-bubble");
const statCleanVal = byId("stat-clean-val");
const statCleanBar = byId("stat-clean-bar");
const btnBase = byId("tier-base");
const btnCozy = byId("tier-cozy");
const btnFull = byId("tier-full");

// --- Pure 3D Scene (matched camera scale & warmth to index.html) ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdcd3c5);

const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.1, 45);
const CAM_BASE = new THREE.Vector3(0.0, 1.78, 6.25);
const CAM_TARGET = new THREE.Vector3(0.0, 1.15, -1.2);
camera.position.copy(CAM_BASE);
camera.lookAt(CAM_TARGET);

function getCameraMetrics() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const portrait = Math.max(0, Math.min(1, (1.15 - aspect) / 0.70));
  return {
    aspect,
    portrait,
    fov: 35 + portrait * 21.5,
    baseZ: CAM_BASE.z + portrait * 1.60,
    maxPanX: 0.45 + portrait * 0.95,
  };
}
let camMetrics = getCameraMetrics();
camera.fov = camMetrics.fov;
camera.position.z = camMetrics.baseZ;
camera.updateProjectionMatrix();

const camPan = {
  current: 0,
  target: 0,
  vel: 0,
  dragging: false,
  pointerId: null as number | null,
  lastX: 0,
  zoomCurrent: 0,
  zoomTarget: 0,
  yOffsetCurrent: 0,
  yOffsetTarget: 0,
  lookXCurrent: 0,
  lookXTarget: 0,
  lookZCurrent: 0,
  lookZTarget: 0,
};
const clampPan = (v: any) => Math.max(-camMetrics.maxPanX, Math.min(camMetrics.maxPanX, v));

const pointer = { nx: 0, ny: 0 };
window.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  pointer.nx = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.ny = (e.clientY / window.innerHeight) * 2 - 1;
});

const isMobileGpu = window.innerWidth < 768 || (navigator.maxTouchPoints || 0) > 0;
const renderer = createSafeWebGLRenderer({ antialias: !isMobileGpu, powerPreference: "high-performance" });
if (renderer) {
  const isSoftwareGpu = (() => {
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      const glRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : "";
      return /swiftshader|llvmpipe|software/i.test(glRenderer);
    } catch {
      return false;
    }
  })();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (isMobileGpu || isSoftwareGpu) ? 1.0 : 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGpu;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.touchAction = "none";
  wrap.appendChild(renderer.domElement);

  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    camPan.dragging = true;
    camPan.pointerId = e.pointerId;
    camPan.lastX = e.clientX;
    camPan.vel = 0;
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}
  });
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (!camPan.dragging || e.pointerId !== camPan.pointerId) return;
    const dx = e.clientX - camPan.lastX;
    camPan.lastX = e.clientX;
    const scale = (camMetrics.maxPanX * 1.45) / Math.max(260, Math.min(window.innerWidth, 560));
    const delta = -dx * scale;
    camPan.target = clampPan(camPan.target + delta);
    camPan.vel = delta * 0.45;
  });
  const endCamDrag = (e: any) => {
    if (!camPan.dragging || (e.pointerId !== undefined && e.pointerId !== camPan.pointerId)) return;
    camPan.dragging = false;
    camPan.pointerId = null;
  };
  renderer.domElement.addEventListener("pointerup", endCamDrag);
  renderer.domElement.addEventListener("pointercancel", endCamDrag);

  // Defer PMREM RoomEnvironment cubemap generation on hardware GPUs (skip on software SwiftShader to avoid compositor stalls)
  const schedulePmrem = () => {
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      const glRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : "";
      if (/swiftshader|llvmpipe|software/i.test(glRenderer)) return;
    } catch {}
    void import("three/examples/jsm/environments/RoomEnvironment.js")
      .then(({ RoomEnvironment }) => {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.34;
        pmrem.dispose();
      })
      .catch(() => {});
  };
  const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => void) | undefined;
  window.setTimeout(() => {
    if (ric) ric(schedulePmrem, { timeout: 1200 });
    else schedulePmrem();
  }, 800);
} else {
  mountWebGLFallback(wrap, "Санузел и уход");
}

const hemi = new THREE.HemisphereLight(0xfff4e2, 0x8e7c68, 0.62);
scene.add(hemi);

const windowSun = new THREE.DirectionalLight(0xffe7c2, 1.48);
windowSun.position.set(5.2, 4.4, 2.2);
(windowSun as any).castShadow = true;
const bathShadowRes = isMobileGpu ? 512 : 1024;
windowSun.shadow.mapSize.set(bathShadowRes, bathShadowRes);
windowSun.shadow.camera.near = 0.5;
windowSun.shadow.camera.far = 18;
windowSun.shadow.camera.left = -5.0;
windowSun.shadow.camera.right = 5.0;
windowSun.shadow.camera.top = 4.5;
windowSun.shadow.camera.bottom = -2.5;
windowSun.shadow.bias = -0.0005;
scene.add(windowSun);

const frontFill = new THREE.DirectionalLight(0xfff5e8, 0.36);
frontFill.position.set(-2.5, 2.8, 5.6);
scene.add(frontFill);

// --- Procedural PBR Maps (512x512 desktop / 256x256 mobile for fast startup & crisp travertine!) ---
function makeLargeTileMaps(baseHex: any, groutHex: any, cols: any, rows: any, repX: any, repY: any) {
  const S = isMobileGpu ? 256 : 512;
  const c = document.createElement("canvas");
  const b = document.createElement("canvas");
  c.width = b.width = S; c.height = b.height = S;
  const g = c.getContext("2d")!;
  const bg = b.getContext("2d")!;
  g.fillStyle = groutHex; g.fillRect(0, 0, S, S);
  bg.fillStyle = "#525252"; bg.fillRect(0, 0, S, S);
  const col = new THREE.Color(baseHex);
  const tw = S / cols, th = S / rows, gap = S / 170;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * tw + gap / 2, y = r * th + gap / 2, w = tw - gap, h = th - gap;
      const tc = col.clone().offsetHSL(0, 0, (((r * 7 + k * 13) % 5) - 2) * 0.007);
      g.fillStyle = "#" + tc.getHexString();
      g.fillRect(x, y, w, h);
      // Subtle travertine mineral veining inside each tile
      g.strokeStyle = "rgba(148,130,104,0.11)";
      g.lineWidth = Math.max(1, S / 260);
      for (let v = 0; v < 3; v++) {
        const vy = y + h * (0.24 + v * 0.26);
        g.beginPath();
        g.moveTo(x + 2, vy);
        g.quadraticCurveTo(x + w * 0.5, vy + ((r + k + v) % 2 ? 6 : -6), x + w - 2, vy + 2);
        g.stroke();
      }
      bg.fillStyle = "#e6e6e6";
      bg.fillRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(repX, repY); map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(repX, repY);
  return { map, bump };
}

function makeWaffleMatBump() {
  const S = isMobileGpu ? 128 : 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#7a7a7a";
  g.fillRect(0, 0, S, S);
  const step = S / 16;
  for (let y = 0; y < S; y += step) {
    for (let x = 0; x < S; x += step) {
      g.fillStyle = "#dcdcdc";
      g.fillRect(x + 1, y + 1, step - 3, step - 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

function makeGlassSheenTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8fd0d6";
  g.fillRect(0, 0, 256, 512);
  // Subtle diagonal studio glass reflection bands so tempered glass reads unmistakably!
  const grad = g.createLinearGradient(0, 0, 256, 512);
  grad.addColorStop(0.0, "rgba(255,255,255,0.08)");
  grad.addColorStop(0.28, "rgba(255,255,255,0.45)");
  grad.addColorStop(0.36, "rgba(255,255,255,0.08)");
  grad.addColorStop(0.62, "rgba(255,255,255,0.32)");
  grad.addColorStop(0.72, "rgba(255,255,255,0.05)");
  grad.addColorStop(1.0, "rgba(110,175,180,0.22)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeMirrorGradientTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 256, 512);
  grad.addColorStop(0.0, "#eef3f5");
  grad.addColorStop(0.35, "#dce3e6");
  grad.addColorStop(0.50, "#f5f7f6");
  grad.addColorStop(0.68, "#d4d0c7");
  grad.addColorStop(1.0, "#c8c2b6");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeFrostedWindowTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#e6f2f8");
  grad.addColorStop(1, "#fffaf0");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBraidedRugTex() {
  const S = isMobileGpu ? 256 : 512;
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#cbb89d"; g.fillRect(0, 0, S, S);
  const step = S / 64;
  for (let r = step * 1.5; r < S * 0.49; r += step) {
    g.strokeStyle = Math.round(r / step) % 2 === 0 ? "#a99274" : "#dfd1bc";
    g.lineWidth = step * 0.6;
    g.beginPath(); g.arc(S / 2, S / 2, r, 0, Math.PI * 2); g.stroke();
  }
  // Contrasting sage outer border ring so the rug reads crisply against the travertine floor
  g.strokeStyle = "#7d9c76";
  g.lineWidth = S * 0.036;
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.445, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "#f2ebe0";
  g.lineWidth = S * 0.012;
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.405, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// --- Architectural Shell (Zero cracks, baseboards, cornice, framed window, ceiling lights!) ---
const wallMaps = makeLargeTileMaps("#e5d7c1", "#cfc0a8", 2, 4, 2.8, 1.8);
const wallMat = new THREE.MeshStandardMaterial({ map: wallMaps.map, bumpMap: wallMaps.bump, bumpScale: 0.012, roughness: 0.72 });

const floorMaps = makeLargeTileMaps("#ddd2c0", "#c4b8a5", 2, 2, 4.2, 5.6);
const floorMat = new THREE.MeshStandardMaterial({ map: floorMaps.map, bumpMap: floorMaps.bump, bumpScale: 0.014, roughness: 0.52 });

const floor = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 12.6), floorMat);
floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 2.7); (floor as any).receiveShadow = true; scene.add(floor);

const backWall = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.6), wallMat);
backWall.position.set(0, 1.8, -2.25); (backWall as any).receiveShadow = true; scene.add(backWall);

const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.6), wallMat);
leftWall.rotation.y = Math.PI / 2; leftWall.position.set(-3.25, 1.8, 1.0); (leftWall as any).receiveShadow = true; scene.add(leftWall);

const rightWallGroup = new THREE.Group();
scene.add(rightWallGroup);

// Right wall (exact aligned spans — ZERO crack under window!)
const rTop = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 0.95), wallMat);
rTop.rotation.y = -Math.PI / 2; rTop.position.set(3.2, 3.125, 1.0); (rTop as any).receiveShadow = true; rightWallGroup.add(rTop);
const rBot = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.25), wallMat);
rBot.rotation.y = -Math.PI / 2; rBot.position.set(3.2, 0.625, 1.0); (rBot as any).receiveShadow = true; rightWallGroup.add(rBot);
const rBack = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.40), wallMat);
rBack.rotation.y = -Math.PI / 2; rBack.position.set(3.2, 1.95, -1.20); (rBack as any).receiveShadow = true; rightWallGroup.add(rBack);
const rFront = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 1.40), wallMat);
rFront.rotation.y = -Math.PI / 2; rFront.position.set(3.2, 1.95, 2.825); (rFront as any).receiveShadow = true; rightWallGroup.add(rFront);

// Full recessed right bathroom window (casings, mullion, handle, frosted gradient glass)
const winFrameMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.35 });
const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({ map: makeFrostedWindowTex() }));
winGlass.rotation.y = -Math.PI / 2; winGlass.position.set(3.36, 1.95, 0.55); rightWallGroup.add(winGlass);
const winSill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 1.48), winFrameMat);
winSill.position.set(3.26, 1.25, 0.55); rightWallGroup.add(winSill);
const winHead = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 1.48), winFrameMat);
winHead.position.set(3.26, 2.65, 0.55); rightWallGroup.add(winHead);
const winJambL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.46, 0.055), winFrameMat);
winJambL.position.set(3.26, 1.95, -0.17); rightWallGroup.add(winJambL);
const winJambR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.46, 0.055), winFrameMat);
winJambR.position.set(3.26, 1.95, 1.27); rightWallGroup.add(winJambR);
const winMullion = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.38, 0.045), winFrameMat);
winMullion.position.set(3.32, 1.95, 0.55); rightWallGroup.add(winMullion);
const winHandle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.018), new THREE.MeshStandardMaterial({ color: 0xcfd4d8, metalness: 0.9, roughness: 0.18 }));
winHandle.position.set(3.28, 1.90, 0.51); rightWallGroup.add(winHandle);

// Architectural Baseboards & Ceiling Cornice + 3 Recessed Downlights
const trimMat = new THREE.MeshStandardMaterial({ color: 0xeee7dc, roughness: 0.55 });
const bbBack = new THREE.Mesh(new THREE.BoxGeometry(5.15, 0.09, 0.022), trimMat);
bbBack.position.set(-0.67, 0.045, -2.24); scene.add(bbBack);
const bbLeft = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.09, 6.8), trimMat);
bbLeft.position.set(-3.24, 0.045, 1.0); scene.add(bbLeft);
const bbRight = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.09, 5.4), trimMat);
bbRight.position.set(3.19, 0.045, 1.5); rightWallGroup.add(bbRight);
const corniceBack = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.05, 0.04), trimMat);
corniceBack.position.set(0, 3.525, -2.23); scene.add(corniceBack);

// P0.5 FIX: Warm softly lit ceiling (eliminates dark gray top bar!) + gentle vanity light
const ceiling = new THREE.Mesh(
  new THREE.PlaneGeometry(8.6, 12.6),
  new THREE.MeshStandardMaterial({ color: 0xf4ece0, emissive: 0xf4ece0, emissiveIntensity: 0.28, roughness: 0.90 }),
);
ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, 3.55, 2.7); scene.add(ceiling);
const vanityLight = new THREE.PointLight(0xffe9c2, 1.05, 4.6, 1.6);
vanityLight.position.set(-2.72, 2.18, -0.55);
scene.add(vanityLight);
const ceilingLights: Array<{ ring: THREE.Mesh; bulb: THREE.Mesh; baseX: number; shiftMode: "left" | "center" | "right" }> = [];
for (const [lx, lz, shiftMode] of [[-1.6, -0.6, "left"], [0.4, -0.6, "center"], [2.4, -1.4, "right"]] as const) {
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 24), new THREE.MeshStandardMaterial({ color: 0xd0d4d8, metalness: 0.85, roughness: 0.2 }));
  ring.position.set(lx, 3.544, lz); scene.add(ring);
  const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.014, 24), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  bulb.position.set(lx, 3.541, lz); scene.add(bulb);
  ceilingLights.push({ ring, bulb, baseX: lx, shiftMode });
}

// Floating oak wall shelf above bathtub with candles & trailing eucalyptus (P2.4)
const bathShelf = new THREE.Group();
{
  bathShelf.position.set(-1.38, 2.08, -2.14);
  const shWood = new THREE.MeshStandardMaterial({ color: 0xc99c6b, roughness: 0.5 });
  const plank = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.048, 0.20, 2, 0.01), shWood);
  (plank as any).castShadow = true; (plank as any).receiveShadow = true;
  bathShelf.add(plank);
  const cGlass = new THREE.MeshStandardMaterial({ color: 0xc97b42, emissive: 0xffb85c, emissiveIntensity: 0.22, roughness: 0.28 });
  const cWax = new THREE.MeshStandardMaterial({ color: 0xd99058, emissive: 0xffc670, emissiveIntensity: 0.24, roughness: 0.45 });
  const cFlame = new THREE.MeshBasicMaterial({ color: 0xffe49c });
  for (const [cx, ch, mat] of [[-0.36, 0.125, cGlass], [-0.20, 0.088, cWax]] as const) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.036, ch, 14), mat);
    c.position.set(cx, 0.024 + ch / 2, 0.01);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.032, 8), cFlame);
    fl.position.set(cx, 0.024 + ch + 0.018, 0.01);
    bathShelf.add(c, fl);
  }
  const jar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.044, 0.12, 14),
    new THREE.MeshStandardMaterial({ color: 0x6f946b, roughness: 0.34 }),
  );
  jar.position.set(0.05, 0.084, 0);
  const jarCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.032, 12),
    new THREE.MeshStandardMaterial({ color: 0xd2ad62, metalness: 0.78, roughness: 0.28 }),
  );
  jarCap.position.set(0.05, 0.158, 0);
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.048, 0.098, 14),
    new THREE.MeshStandardMaterial({ color: 0x5c8058, roughness: 0.62 }),
  );
  pot.position.set(0.36, 0.073, 0.01);
  const eucMat = new THREE.MeshStandardMaterial({ color: 0x4b7d4e, roughness: 0.48 });
  for (let i = 0; i < 7; i++) {
    const lf = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), eucMat);
    lf.scale.set(1.15, 0.25, 0.78);
    lf.position.set(0.36 + Math.sin(i * 1.3) * 0.065, 0.12 - i * 0.045, 0.08 + (i % 2) * 0.02);
    bathShelf.add(lf);
  }
  bathShelf.add(jar, jarCap, pot);
  scene.add(bathShelf);
}

// Contrasting Round Braided Bath Rug + Beveled Waffle Cotton Shower Mat (P1.2)
const rug = new THREE.Mesh(
  new THREE.CylinderGeometry(1.48, 1.50, 0.028, 64),
  new THREE.MeshStandardMaterial({ map: makeBraidedRugTex(), roughness: 0.94 })
);
rug.position.set(-0.08, 0.014, 0.25); (rug as any).receiveShadow = true; scene.add(rug);

const showerMat = new THREE.Mesh(
  new RoundedBoxGeometry(0.88, 0.026, 0.50, 3, 0.012),
  new THREE.MeshStandardMaterial({ color: 0x8ea688, bumpMap: makeWaffleMatBump(), bumpScale: 0.018, roughness: 0.94 })
);
showerMat.position.set(2.48, 0.013, -0.82); (showerMat as any).receiveShadow = true; scene.add(showerMat);

// --- Load Audited Complete 3D Bathroom Kit ---
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const glassSheenTex = makeGlassSheenTex();
const mirrorGradTex = makeMirrorGradientTex();
const kitParts: Record<string, any> = {};
let showerDoorPivot: any = null;
let showerDoorAngle = 0;
let showerDoorTarget = 0;

// 2-step wooden step-stool parked next to vanity so mascot reaches mirror & sink!
const STOOL_PARKED = new THREE.Vector3(-2.90, 0.0, 0.18);
const STOOL_ACTIVE = new THREE.Vector3(-2.42, 0.0, -0.55);
let stoolSlideT = 0;
let stoolSlideTarget = 0;

const vanityStepStool = new THREE.Group();
vanityStepStool.name = "VanityStepStool";
vanityStepStool.position.copy(STOOL_PARKED);
{
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xd6b48c, roughness: 0.56, metalness: 0.04 });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0xb48b5e, roughness: 0.62 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x3a3228, roughness: 0.88 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x779b73, roughness: 0.85 });

  // Side A-frame cheek supports (left/right along Z)
  for (const sz of [-0.185, 0.185]) {
    const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.45, 0.032), woodDarkMat);
    backLeg.position.set(-0.14, 0.225, sz);
    (backLeg as any).castShadow = true; (backLeg as any).receiveShadow = true;
    vanityStepStool.add(backLeg);

    const midLeg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.45, 0.032), woodDarkMat);
    midLeg.position.set(0.06, 0.225, sz);
    (midLeg as any).castShadow = true; (midLeg as any).receiveShadow = true;
    vanityStepStool.add(midLeg);

    const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.032), woodDarkMat);
    frontLeg.position.set(0.20, 0.11, sz);
    (frontLeg as any).castShadow = true; (frontLeg as any).receiveShadow = true;
    vanityStepStool.add(frontLeg);

    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.028), woodDarkMat);
    sideRail.position.set(0.03, 0.09, sz);
    vanityStepStool.add(sideRail);

    for (const fx of [-0.14, 0.06, 0.20]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.016, 0.038), padMat);
      foot.position.set(fx, 0.008, sz);
      vanityStepStool.add(foot);
    }
  }
  // Lower step tread (top y=0.23m)
  const lowStep = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.032, 0.36), woodMat);
  lowStep.position.set(0.13, 0.214, 0);
  (lowStep as any).castShadow = true; (lowStep as any).receiveShadow = true;
  vanityStepStool.add(lowStep);
  const lowGrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.006, 0.30), gripMat);
  lowGrip.position.set(0.13, 0.233, 0);
  vanityStepStool.add(lowGrip);

  // Top standing platform (top flush at y=0.460m!)
  const topStep = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 0.40), woodMat);
  topStep.position.set(-0.05, 0.444, 0);
  (topStep as any).castShadow = true; (topStep as any).receiveShadow = true;
  vanityStepStool.add(topStep);
  const topGrip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.006, 0.33), gripMat);
  topGrip.position.set(-0.05, 0.463, 0);
  vanityStepStool.add(topGrip);
}
scene.add(vanityStepStool);

if (renderer) loader.load("./assets/x5/X5_Bathroom_Kit.glb", (gltf) => {
  const root = gltf.scene;
  const placements = {
    Bath_Vanity: { pos: new THREE.Vector3(-3.23, 0.0, -0.55), rotY: -Math.PI / 2 },
    Bath_Plant: { pos: new THREE.Vector3(-2.68, 0.0, -1.92), rotY: 0.4 },
    Bath_Toilet: { pos: new THREE.Vector3(0.82, 0.0, -2.23), rotY: Math.PI },
    // Shower FLUSH in back-right corner (X: 1.90..3.18, Z: -2.23..-1.21) with L-shaped glass!
    Bath_Shower: { pos: new THREE.Vector3(2.54, 0.0, -2.23), rotY: Math.PI },
    Bath_TowelRail: { pos: new THREE.Vector3(3.16, 1.52, -0.68), rotY: Math.PI / 2 },
    // Bug (г) FIX: Separate Bath_Stool & Bath_Basket cleanly from vanityStepStool (-2.90, 0, 0.18)!
    Bath_Tub: { pos: new THREE.Vector3(-1.38, 0.0, -1.58), rotY: Math.PI },
    Bath_Stool: { pos: new THREE.Vector3(-1.88, 0.0, 1.24), rotY: 0.35 },
    Bath_Basket: { pos: new THREE.Vector3(2.58, 0.0, 0.72), rotY: -0.45 },
  };

  for (const [name, spec] of Object.entries(placements)) {
    const grp = root.getObjectByName(name);
    if (!grp) continue;
    grp.position.copy(spec.pos);
    grp.rotation.y = spec.rotY;
    if (name === "Bath_Shower") {
      // Create hinged pivot at Shower_CornerPost (0.62, 0, -1.0) so glass door swings open into room!
      const hingePos = new THREE.Vector3(0.62, 0.0, -1.0);
      const doorPivot = new THREE.Group();
      doorPivot.name = "ShowerDoorPivot";
      doorPivot.position.copy(hingePos);
      const doorPartNames = ["Shower_GlassDoor", "Shower_DoorHandle", "Shower_HandlePin1", "Shower_HandlePin2", "Shower_GlassEdge1"];
      let movedCount = 0;
      for (const partName of doorPartNames) {
        const part: any = grp.getObjectByName(partName);
        if (part && part.parent === grp) {
          part.position.sub(hingePos);
          doorPivot.add(part);
          movedCount++;
        }
      }
      if (movedCount > 0) {
        grp.add(doorPivot);
        showerDoorPivot = doorPivot;
      }
    }
    grp.traverse((o: any) => {
      if (!(o as any).isMesh) return;
      (o as any).castShadow = true;
      (o as any).receiveShadow = true;
      const mats = Array.isArray((o as any).material) ? (o as any).material : [(o as any).material];
      for (const m of mats) {
        if (m.name === "Bath_ShowerGlass") {
          (o as any).material = new THREE.MeshPhysicalMaterial({
            map: glassSheenTex,
            color: 0x9cd2d8,
            roughness: 0.06,
            metalness: 0.08,
            reflectivity: 0.95,
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
            transparent: true,
            opacity: 0.30,
            envMapIntensity: 1.8,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          (o as any).castShadow = false;
        }
        if (m.name === "Bath_MirrorGlass") {
          (o as any).material = new THREE.MeshStandardMaterial({
            map: mirrorGradTex,
            roughness: 0.12,
            metalness: 0.32,
          });
        }
        // P2.4: Soften dark vanity mirror frame to warm brushed brass + glow on vanity bar light
        if (name === "Bath_Vanity" && (/frame/i.test(o.name || "") || /black|darkmetal/i.test(m.name || ""))) {
          (o as any).material = new THREE.MeshStandardMaterial({ color: 0xd2ad62, metalness: 0.78, roughness: 0.28 });
        }
        if (name === "Bath_Vanity" && /barlight|light/i.test(o.name || "")) {
          (o as any).material = new THREE.MeshStandardMaterial({
            color: 0xfff8e8,
            emissive: 0xffecc2,
            emissiveIntensity: 1.45,
            roughness: 0.25,
          });
        }
      }
    });
    // P2.4: Add cozy spa props onto the empty bathtub caddy tray (candle, rolled sage towel, salt jar)
    if (name === "Bath_Tub") {
      const caddy = grp.getObjectByName("Tub_Caddy");
      if (caddy) {
        grp.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(caddy);
        const topWorld = new THREE.Vector3(
          (box.min.x + box.max.x) * 0.5,
          box.max.y,
          (box.min.z + box.max.z) * 0.5,
        );
        const localTop = grp.worldToLocal(topWorld);
        const caddyProps = new THREE.Group();
        caddyProps.position.copy(localTop);
        const towel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.044, 0.044, 0.17, 14),
          new THREE.MeshStandardMaterial({ color: 0x7d9c76, roughness: 0.92 }),
        );
        towel.rotation.z = Math.PI / 2;
        towel.position.set(0.0, 0.044, 0.14);
        const candle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.034, 0.032, 0.078, 14),
          new THREE.MeshStandardMaterial({ color: 0xfbf3e3, emissive: 0xffc66e, emissiveIntensity: 0.35, roughness: 0.45 }),
        );
        candle.position.set(0.02, 0.039, -0.04);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.03, 8), new THREE.MeshBasicMaterial({ color: 0xffe6a0 }));
        flame.position.set(0.02, 0.092, -0.04);
        const saltJar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.034, 0.088, 14),
          new THREE.MeshStandardMaterial({ color: 0xe9dfd0, roughness: 0.28 }),
        );
        saltJar.position.set(-0.02, 0.044, -0.17);
        caddyProps.add(towel, candle, flame, saltJar);
        grp.add(caddyProps);
      }
    }
    kitParts[name] = grp;
    scene.add(grp);
  }
  applyMobileBathroomLayout(camMetrics.portrait);
  applyTier(bathTier);
});

// --- 1. REAL SINK FAUCET WATER STREAM + BASIN RIPPLES ---
const faucetWaterGroup = new THREE.Group();
faucetWaterGroup.visible = false;
const waterMat = new THREE.MeshStandardMaterial({
  color: 0xbfefff, roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.80,
});
const faucetStream = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.009, 0.095, 10), waterMat);
faucetStream.position.set(-3.01, 0.938, -0.55);
faucetWaterGroup.add(faucetStream);

const basinRipples: any[] = [];
for (let i = 0; i < 2; i++) {
  const rp = new THREE.Mesh(
    new THREE.RingGeometry(0.015, 0.028, 24),
    new THREE.MeshBasicMaterial({ color: 0xe8f9ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
  );
  rp.rotation.x = -Math.PI / 2;
  rp.position.set(-3.00, 0.908, -0.55);
  rp.userData = { phase: i * 0.5 };
  faucetWaterGroup.add(rp);
  basinRipples.push(rp);
}
scene.add(faucetWaterGroup);

// --- 2. DENSE 90-STREAK RAIN SHOWER + TRAY RIPPLES + RISING STEAM (Aligned over POS_SHOWER_IN!) ---
const rainGroup = new THREE.Group();
rainGroup.position.set(2.50, 0.0, -1.72);
rainGroup.visible = false;
const dropMat = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.74 });
const rainDrops: any[] = [];
for (let i = 0; i < 90; i++) {
  const ang = (i * 2.39996); // golden angle disc distribution
  const r = Math.sqrt((i + 0.5) / 90) * 0.14;
  const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.24, 5), dropMat);
  drop.position.set(Math.cos(ang) * r, 0.1 + (i * 0.19) % 2.05, Math.sin(ang) * r);
  drop.userData = { speed: 3.2 + (i % 5) * 0.35 };
  rainGroup.add(drop);
  rainDrops.push(drop);
}
const trayRipples: any[] = [];
for (let i = 0; i < 8; i++) {
  const rp = new THREE.Mesh(
    new THREE.RingGeometry(0.016, 0.028, 20),
    new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  rp.rotation.x = -Math.PI / 2;
  const a = (i / 8) * Math.PI * 2;
  rp.position.set(Math.cos(a) * 0.18, 0.082, Math.sin(a) * 0.18);
  rp.userData = { phase: i * 0.125 };
  rainGroup.add(rp);
  trayRipples.push(rp);
}
const steamPuffs: any[] = [];
for (let i = 0; i < 10; i++) {
  const st = new THREE.Mesh(
    new THREE.SphereGeometry(0.14 + (i % 3) * 0.04, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false })
  );
  st.userData = { ox: ((i % 5) - 2) * 0.14, oz: (Math.floor(i / 5) - 0.5) * 0.24, phase: i * 0.1 };
  rainGroup.add(st);
  steamPuffs.push(st);
}
scene.add(rainGroup);

// --- 3D Mascot Station Positions & Head/Hand-Mounted Care Props ---
const MASCOT_BASE_YAW = 0.0;
const POS_HOME: THREE.Vector3 = new THREE.Vector3(-0.08, 0.028, 0.25);
const POS_SINK_APPROACH = new THREE.Vector3(-2.02, 0.0, -0.55);
const POS_SINK_STOOL = new THREE.Vector3(-2.47, 0.46, -0.55);
const POS_SHOWER_ENTRY = new THREE.Vector3(2.34, 0.015, -0.70);
const POS_SHOWER_IN = new THREE.Vector3(2.50, 0.08, -1.72);

const mascotPivot = new THREE.Group();
mascotPivot.position.copy(POS_HOME);
mascotPivot.rotation.y = MASCOT_BASE_YAW;
scene.add(mascotPivot);

// Subtle dust motes around mascot when cleanliness < 55
const dustGroup = new THREE.Group();
dustGroup.visible = false;
const dustMat = new THREE.MeshBasicMaterial({ color: 0xb09a82, transparent: true, opacity: 0.45 });
const dustMotes: any[] = [];
for (let i = 0; i < 14; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.011 + (i % 3) * 0.004, 8, 8), dustMat);
  const ang = (i / 14) * Math.PI * 2;
  const rad = 0.24 + (i % 4) * 0.045;
  const baseY = 0.28 + (i % 6) * 0.14;
  m.position.set(Math.cos(ang) * rad, baseY, Math.sin(ang) * rad);
  m.userData = { ang, rad, baseY, speed: 0.45 + (i % 3) * 0.2 };
  dustGroup.add(m);
  dustMotes.push(m);
}
mascotPivot.add(dustGroup);

// Scene-level 3D Toothbrush (origin z=0 sits inside left fist; no handle tail sticking through palm!)
const toothbrushGroup = new THREE.Group();
toothbrushGroup.visible = false;
const tbHandleMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.28, metalness: 0.08 });
const tbNeckMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
const tbBristleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
const tbPasteMat = new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.22, emissive: 0x059669, emissiveIntensity: 0.15 });
const tbHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.14, 12), tbHandleMat);
tbHandle.rotation.x = Math.PI / 2;
tbHandle.position.z = 0.048; // spans z=-0.022..+0.118 so rear stays cleanly enclosed in fist
toothbrushGroup.add(tbHandle);
const tbNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.085, 10), tbNeckMat);
tbNeck.rotation.x = Math.PI / 2;
tbNeck.position.z = 0.152;
toothbrushGroup.add(tbNeck);
const tbHead = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.014, 0.046), tbNeckMat);
tbHead.position.set(0, 0.0, 0.214);
toothbrushGroup.add(tbHead);
const tbBristles = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.020, 0.040), tbBristleMat);
tbBristles.position.set(0, 0.014, 0.214);
toothbrushGroup.add(tbBristles);
const tbPaste = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), tbPasteMat);
tbPaste.scale.set(0.85, 0.55, 1.45);
tbPaste.position.set(0, 0.025, 0.214);
toothbrushGroup.add(tbPaste);
scene.add(toothbrushGroup);

// Build headMount & torsoMount 3D props cleanly per mascot rig (Pyaterik + Pyatyusha!)
function attachBathPropsToRig(rig: any) {
  if (!rig || !rig.headMount || rig.bathProps) return;
  const soapMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.04, transparent: true, opacity: 0.94 });

  // 1. Face Foam (clinging on both cheeks, nose bridge & forehead in headMount space)
  const headFoamGroup = new THREE.Group();
  headFoamGroup.visible = false;
  const cheekCoords = [
    [-0.19, -0.07, 0.37, 0.036], [-0.24, -0.04, 0.34, 0.030], [-0.14, -0.09, 0.39, 0.028],
    [-0.22, -0.10, 0.34, 0.026], [0.19, -0.07, 0.37, 0.036],  [0.24, -0.04, 0.34, 0.030],
    [0.14, -0.09, 0.39, 0.028],  [0.22, -0.10, 0.34, 0.026],  [0.0, -0.04, 0.425, 0.028],
    [-0.08, 0.13, 0.40, 0.028],  [0.08, 0.13, 0.40, 0.028],   [0.0, 0.16, 0.39, 0.030],
  ];
  const faceFoamPuffs: any[] = [];
  for (let i = 0; i < cheekCoords.length; i++) {
    const [cx, cy, cz, cr] = cheekCoords[i];
    const b = new THREE.Mesh(new THREE.SphereGeometry(cr, 12, 12), soapMat);
    b.position.set(cx, cy, cz);
    b.userData = { base: new THREE.Vector3(cx, cy, cz), phase: i * 0.65 };
    headFoamGroup.add(b);
    faceFoamPuffs.push(b);
  }
  rig.headMount.add(headFoamGroup);

  // 2. Shampoo Crown Lather (fluffy bubbles on hair crown + shoulder foam on torsoMount)
  const shampooGroup = new THREE.Group();
  shampooGroup.visible = false;
  const crownSpecs = [
    [0, 0.41, 0.0, 0.105], [-0.12, 0.38, 0.05, 0.082], [0.12, 0.38, 0.05, 0.082],
    [-0.18, 0.33, -0.04, 0.072], [0.18, 0.33, -0.04, 0.072], [0.0, 0.37, -0.13, 0.085],
    [-0.08, 0.40, -0.10, 0.072], [0.08, 0.40, -0.10, 0.072], [0.0, 0.38, 0.13, 0.076],
    [-0.10, 0.35, 0.14, 0.062], [0.10, 0.35, 0.14, 0.062], [0.22, 0.28, 0.04, 0.054],
    [-0.22, 0.28, 0.04, 0.054],
  ];
  const crownPuffs: any[] = [];
  for (let i = 0; i < crownSpecs.length; i++) {
    const [sx, sy, sz, sr] = crownSpecs[i];
    const p = new THREE.Mesh(new THREE.SphereGeometry(sr, 12, 12), soapMat);
    p.position.set(sx, sy, sz);
    p.userData = { baseY: sy, phase: i * 0.55 };
    shampooGroup.add(p);
    crownPuffs.push(p);
  }
  rig.headMount.add(shampooGroup);

  const bodyFoamGroup = new THREE.Group();
  bodyFoamGroup.visible = false;
  if (rig.torsoMount) {
    for (let i = 0; i < 10; i++) {
      const az = (i / 10) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.036 + (i % 3) * 0.01, 10, 10), soapMat);
      p.position.set(Math.cos(az) * 0.20, 0.04 + (i % 4) * 0.05, Math.sin(az) * 0.19);
      bodyFoamGroup.add(p);
    }
    rig.torsoMount.add(bodyFoamGroup);
  }

  // 3. Mint Toothpaste Mouth Foam + Flush Mouth Anchor (calibrated to sculpted X5 mouth at z=0.354)
  const mouthFoamGroup = new THREE.Group();
  mouthFoamGroup.visible = false;
  const mintFoamMat = new THREE.MeshStandardMaterial({ color: 0xecfdf5, roughness: 0.18, emissive: 0xa7f3d0, emissiveIntensity: 0.12 });
  const mouthCoords = [
    [0.0, -0.102, 0.362, 0.020], [-0.030, -0.098, 0.359, 0.018], [0.030, -0.098, 0.359, 0.018],
    [-0.052, -0.092, 0.354, 0.015], [0.052, -0.092, 0.354, 0.015], [0.0, -0.118, 0.358, 0.016],
    [-0.022, -0.116, 0.356, 0.014], [0.022, -0.116, 0.356, 0.014],
  ];
  const mouthFoamPuffs: any[] = [];
  for (let i = 0; i < mouthCoords.length; i++) {
    const [mx, my, mz, mr] = mouthCoords[i];
    const p = new THREE.Mesh(new THREE.SphereGeometry(mr, 10, 10), mintFoamMat);
    p.position.set(mx, my, mz);
    p.userData = { base: new THREE.Vector3(mx, my, mz), phase: i * 0.8 };
    mouthFoamGroup.add(p);
    mouthFoamPuffs.push(p);
  }
  rig.headMount.add(mouthFoamGroup);

  const mouthTarget = new THREE.Object3D();
  mouthTarget.position.set(0.0, -0.112, 0.376);
  rig.headMount.add(mouthTarget);

  rig.bathProps = {
    headFoamGroup,
    faceFoamPuffs,
    shampooGroup,
    crownPuffs,
    bodyFoamGroup,
    mouthFoamGroup,
    mouthFoamPuffs,
    mouthTarget,
  };
}

function hideAllBathProps(rig: any) {
  if (!rig?.bathProps) return;
  const bp = rig.bathProps;
  bp.headFoamGroup.visible = false;
  bp.shampooGroup.visible = false;
  bp.bodyFoamGroup.visible = false;
  bp.mouthFoamGroup.visible = false;
  toothbrushGroup.visible = false;
}

let mascotMixer: any = null;
let mascotActions = new Map();
let mascotLoadToken = 0;
let currentGender = "male";
let busyProcedure = false;
let speechTimer: any = null;
const proc: any = {
  active: false,
  kind: null,
  phase: "idle",
  waypoints: [] as any[],
  returnWaypoints: [] as any[],
  wpIdx: 0,
  performYaw: MASCOT_BASE_YAW,
  baseY: 0.028,
  phaseT: 0,
  performDur: 3.2,
  walkCycle: 0,
  nextFxAt: 0,
  apiRes: null as any,
};
window.__x5BathDebug = () => ({
  busy: proc.active,
  kind: proc.kind,
  phase: proc.phase,
  phaseT: Number(proc.phaseT.toFixed(2)),
  pos: mascotPivot.position.toArray().map((v) => Number(v.toFixed(2))),
  mascotY: Number(mascotPivot.position.y.toFixed(2)),
  doorAngle: Number(showerDoorAngle.toFixed(3)),
  stoolPos: vanityStepStool.position.toArray().map((v) => Number(v.toFixed(2))),
  portrait: Number(camMetrics.portrait.toFixed(2)),
  camPos: camera.position.toArray().map((v) => Number(v.toFixed(2))),
});

// Compact portrait bathroom staging: pull side walls & fixtures inward on mobile portrait so the whole bathroom is visible at once without overlaps, while keeping desktop (portrait === 0) pixel-identical.
function applyMobileBathroomLayout(portrait: number) {
  const p = Math.max(0, Math.min(1, portrait));
  const leftShift = 1.15 * p;
  const rightShift = 1.10 * p;
  const tubShift = 0.49 * p;
  const toiletShift = -0.56 * p;
  const plantShiftX = 0.87 * p;
  const plantShiftZ = -0.04 * p;
  const plantScale = 1 - 0.20 * p;
  const stoolShiftX = 0.56 * p;
  const basketShiftX = -0.94 * p;
  const rugScale = 1 - 0.24 * p;

  // Architectural walls, baseboards, cornice & lighting
  leftWall.position.x = -3.25 + leftShift;
  bbLeft.position.x = -3.24 + leftShift;
  rightWallGroup.position.x = -rightShift;

  const bbLeftX = -3.245 + leftShift;
  const bbRightX = 1.905 - rightShift;
  const bbSpan = Math.max(0.5, bbRightX - bbLeftX);
  bbBack.scale.x = bbSpan / 5.15;
  bbBack.position.x = (bbLeftX + bbRightX) * 0.5;

  const corniceSpan = Math.max(0.5, (3.25 - rightShift) - (-3.25 + leftShift));
  corniceBack.scale.x = corniceSpan / 6.5;
  corniceBack.position.x = (leftShift - rightShift) * 0.5;

  vanityLight.position.set(-2.72 + leftShift, 2.18, -0.55);
  for (const cl of ceilingLights) {
    const x = cl.shiftMode === "left"
      ? cl.baseX + leftShift * 0.45
      : cl.shiftMode === "right"
        ? cl.baseX - rightShift
        : cl.baseX - rightShift * 0.20;
    cl.ring.position.x = x;
    cl.bulb.position.x = x;
  }

  // Procedural props & water/rain FX
  bathShelf.position.x = -1.38 + tubShift;
  rug.scale.set(rugScale, 1, rugScale);
  showerMat.position.x = 2.48 - rightShift;
  faucetWaterGroup.position.x = leftShift;
  rainGroup.position.x = 2.50 - rightShift;

  // Step-stool endpoints & immediate placement
  STOOL_PARKED.set(-2.90 + leftShift, 0.0, 0.18);
  STOOL_ACTIVE.set(-2.42 + leftShift, 0.0, -0.55);
  const sEase = stoolSlideT * stoolSlideT * (3 - 2 * stoolSlideT);
  vanityStepStool.position.lerpVectors(STOOL_PARKED, STOOL_ACTIVE, sEase);
  vanityStepStool.position.y = Math.sin(stoolSlideT * Math.PI) * 0.025;

  // Mascot animation waypoints (mutated in-place so active proc.waypoints stay synced)
  POS_SINK_APPROACH.set(-2.02 + leftShift, 0.0, -0.55);
  POS_SINK_STOOL.set(-2.47 + leftShift, 0.46, -0.55);
  POS_SHOWER_ENTRY.set(2.34 - rightShift, 0.015, -0.70);
  POS_SHOWER_IN.set(2.50 - rightShift, 0.08, -1.72);

  // Loaded GLB bathroom kit parts (Bath_Shower carries ShowerDoorPivot, Bath_Tub carries caddyProps)
  if (kitParts.Bath_Vanity) kitParts.Bath_Vanity.position.set(-3.23 + leftShift, 0.0, -0.55);
  if (kitParts.Bath_Plant) {
    kitParts.Bath_Plant.position.set(-2.68 + plantShiftX, 0.0, -1.92 + plantShiftZ);
    kitParts.Bath_Plant.scale.setScalar(plantScale);
  }
  if (kitParts.Bath_Toilet) kitParts.Bath_Toilet.position.set(0.82 + toiletShift, 0.0, -2.23);
  if (kitParts.Bath_Shower) kitParts.Bath_Shower.position.set(2.54 - rightShift, 0.0, -2.23);
  if (kitParts.Bath_TowelRail) kitParts.Bath_TowelRail.position.set(3.16 - rightShift, 1.52, -0.68);
  if (kitParts.Bath_Tub) kitParts.Bath_Tub.position.set(-1.38 + tubShift, 0.0, -1.58);
  if (kitParts.Bath_Stool) kitParts.Bath_Stool.position.set(-1.88 + stoolShiftX, 0.0, 1.24);
  if (kitParts.Bath_Basket) kitParts.Bath_Basket.position.set(2.58 + basketShiftX, 0.0, 0.72);

  // Keep mascot anchored to active station if viewport resizes mid-perform/celebrate
  if (proc.active && (proc.phase === "perform" || proc.phase === "celebrate")) {
    if (proc.kind === "foam" || proc.kind === "teeth") {
      mascotPivot.position.x = POS_SINK_STOOL.x;
      mascotPivot.position.z = POS_SINK_STOOL.z;
    } else if (proc.kind === "shower") {
      mascotPivot.position.x = POS_SHOWER_IN.x;
      mascotPivot.position.z = POS_SHOWER_IN.z;
    }
  }
}
applyMobileBathroomLayout(camMetrics.portrait);
let x5State: any = { cleanliness: 100, mood: 85 };

let bathTier = safeStorageGet("x5_bath3d_tier") || "base";
function applyTier(t: any) {
  bathTier = ["base", "cozy", "full"].includes(t) ? t : "base";
  safeStorageSet("x5_bath3d_tier", bathTier);
  btnBase.classList.toggle("is-active", bathTier === "base");
  btnCozy.classList.toggle("is-active", bathTier === "cozy");
  btnFull.classList.toggle("is-active", bathTier === "full");
  if (kitParts.Bath_Stool) kitParts.Bath_Stool.visible = bathTier !== "base";
  if (kitParts.Bath_Basket) kitParts.Bath_Basket.visible = bathTier !== "base";
  if (kitParts.Bath_Tub) kitParts.Bath_Tub.visible = bathTier === "full";
}

function showSpeech(text: any, ms = 3000) {
  speechEl.textContent = text;
  speechEl.classList.add("show");
  if (speechTimer) clearTimeout(speechTimer);
  speechTimer = setTimeout(() => speechEl.classList.remove("show"), ms);
}

function spawnFx(icons: any, count = 6) {
  scene.updateMatrixWorld(true);
  const headWorld = new THREE.Vector3();
  if (activeBathRig?.headMount) {
    activeBathRig.headMount.getWorldPosition(headWorld);
    headWorld.y += 0.30;
  } else {
    mascotPivot.getWorldPosition(headWorld);
    headWorld.y += 1.08;
  }
  const anchor = projectWorldPointToScreen(headWorld, camera);
  for (let i = 0; i < count; i++) {
    const el = document.createElement("div");
    el.className = "float-fx";
    el.textContent = icons[i % icons.length];
    el.style.left = `${Math.round(anchor.x + (Math.random() - 0.5) * 68)}px`;
    el.style.top = `${Math.round(anchor.y + (Math.random() - 0.5) * 32)}px`;
    el.style.animationDelay = `${i * 0.1}s`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }
}

function syncHUD() {
  const clean = Math.round(x5State.cleanliness ?? 100);
  const dirty = clean < 55;
  statCleanVal.textContent = `${clean}%`;
  statCleanBar.style.width = `${clean}%`;
  const dot = byId("stat-clean-dot");
  if (dot) dot.className = "dot" + (dirty ? " warn" : "");
  dustGroup.visible = dirty && !busyProcedure;
}

const mascotCache = new Map();
const ONE_SHOT_CLIPS = new Set([
  "x5-greet", "x5-celebrate", "x5-wash-sparkle", "x5-react-wave", "x5-react-jump",
  "x5-admire-room", "x5-twirl-outfit", "x5-idle-02", "x5-idle-03", "x5-idle-04"
]);
const PINGPONG_CLIPS = new Set(["x5-wash-lather"]);
let currentAction: any = null;
let currentActionName = "";
let autoBlendingOut = false;

function getBaseIdleName() {
  return (x5State.cleanliness ?? 100) < 55 ? "x5-sad" : "x5-idle-01";
}

function playAnim(name: any, fadeSec = 0.55) {
  if (!mascotActions.size) return;
  const resolvedName = mascotActions.has(name) ? name : (mascotActions.has("x5-idle-01") ? "x5-idle-01" : mascotActions.keys().next().value);
  const target = mascotActions.get(resolvedName);
  if (!target) return;
  const isOneShot = ONE_SHOT_CLIPS.has(resolvedName);
  if (currentAction === target && target.isRunning() && !isOneShot) return;

  if (isOneShot) {
    target.setLoop(THREE.LoopOnce, 1);
    target.clampWhenFinished = true;
  } else if (PINGPONG_CLIPS.has(resolvedName)) {
    target.setLoop(THREE.LoopPingPong, Infinity);
    target.clampWhenFinished = false;
  } else {
    target.setLoop(THREE.LoopRepeat, Infinity);
    target.clampWhenFinished = false;
  }

  const speed = resolvedName === "x5-idle-01" || resolvedName === "x5-sad" ? 0.88
    : PINGPONG_CLIPS.has(resolvedName) ? 0.85 : 0.92;
  target.reset().setEffectiveTimeScale(speed).setEffectiveWeight(1).play();
  if (currentAction && currentAction !== target) {
    currentAction.crossFadeTo(target, fadeSec, false);
  } else {
    target.fadeIn(Math.min(0.4, fadeSec));
  }
  currentAction = target;
  currentActionName = resolvedName;
  autoBlendingOut = false;
}


let activeBathRig: any = null;
async function loadMascot(gender: any) {
  if (!renderer) return;
  const token = ++mascotLoadToken;
  currentGender = gender === "female" ? "female" : "male";

  let entry = mascotCache.get(currentGender);
  if (!entry) {
    const glbUrl = currentGender === "female" ? "./assets/x5/X5_Female.glb" : "./assets/x5/X5_Male.glb";
    const gltf = await loader.loadAsync(glbUrl);
    const rig = prepareMascotRig(gltf.scene, currentGender, loader);
    attachBathPropsToRig(rig);
    const mixer = new THREE.AnimationMixer(rig.root);
    const actions = new Map();
    for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
    entry = { rig, mixer, actions };
    mascotCache.set(currentGender, entry);
  }
  if (token !== mascotLoadToken) return;

  await applyWardrobeToRig(entry.rig, x5State?.wardrobe?.equipped);
  if (token !== mascotLoadToken) return;

  for (let i = mascotPivot.children.length - 1; i >= 0; i--) {
    const ch = mascotPivot.children[i];
    if (ch !== dustGroup) mascotPivot.remove(ch);
  }
  currentAction = null;
  if (activeBathRig) hideAllBathProps(activeBathRig);
  activeBathRig = entry.rig;
  hideAllBathProps(activeBathRig);
  setBathWearablesHidden(activeBathRig, { hideHat: false, hideAcc: false });
  mascotMixer = entry.mixer;
  mascotActions.clear();
  for (const [k, v] of entry.actions) {
    v.stop();
    mascotActions.set(k, v);
  }

  mascotPivot.add(activeBathRig.wrapper);
  mascotPivot.scale.setScalar(1.04);
  resetHeadPose(activeBathRig);
  syncHUD();
  playAnim((x5State.cleanliness ?? 100) < 55 ? "x5-sad" : "x5-greet");
  showSpeech("Наш 3D-санузел готов! Выбери процедуру справа 🚿", 3200);
}

async function runProcedure(kind: any) {
  if (busyProcedure || proc.active) return;
  busyProcedure = true;
  if (!renderer) {
    proc.active = true;
    proc.kind = kind;
    if (kind === "foam") playSfx("wash");
    else if (kind === "shower") playSfx("shower");
    else if (kind === "teeth") playSfx("teeth");
    try {
      const res = await apiClient.post<any>("/x5/wash", { dirty: false });
      if (res?.data?.x5) x5State = res.data.x5;
      else x5State.cleanliness = 100;
      await shell?.refreshState?.();
    } catch {
      x5State.cleanliness = 100;
    } finally {
      proc.active = false;
      proc.phase = "idle";
      proc.kind = null;
      busyProcedure = false;
    }
    syncHUD();
    showSpeech("Чистота 100%! +15 баллов X5 ✨", 2800);
    return;
  }
  dustGroup.visible = false;
  faucetWaterGroup.visible = false;
  rainGroup.visible = false;
  hideAllBathProps(activeBathRig);

  proc.active = true;
  proc.kind = kind;
  proc.phaseT = 0;
  proc.walkCycle = 0;
  proc.wpIdx = 0;
  proc.baseY = 0.028;
  proc.nextFxAt = 0.2;
  proc.apiRes = null;
  showerDoorTarget = 0;
  stoolSlideTarget = (kind === "foam" || kind === "teeth") ? 1 : 0;

  if (kind === "foam") {
    proc.waypoints = [POS_SINK_APPROACH];
    proc.returnWaypoints = [POS_HOME];
    proc.performYaw = -Math.PI / 2 + 0.16;
    proc.performDur = 3.2;
    proc.phase = "walk_to";
    playSfx("wash");
    showSpeech("Подвигаю стульчик к раковине — умываюсь тёплой водой.", 3100);
  } else if (kind === "shower") {
    proc.waypoints = [POS_SHOWER_ENTRY, POS_SHOWER_IN];
    proc.returnWaypoints = [POS_SHOWER_ENTRY, POS_HOME];
    proc.performYaw = -0.22;
    proc.performDur = 3.6;
    proc.phase = "walk_to";
    playSfx("shower");
    showSpeech("Открываю дверцу душа — тёплая вода и шампунь.", 3400);
  } else if (kind === "teeth") {
    proc.waypoints = [POS_SINK_APPROACH];
    proc.returnWaypoints = [POS_HOME];
    proc.performYaw = -Math.PI / 2 + 0.54;
    proc.performDur = 3.2;
    proc.phase = "walk_to";
    playSfx("teeth");
    showSpeech("Встаю на стульчик перед зеркалом чистить зубы.", 3100);
  }

  playAnim("x5-idle-01", 0.25);

  apiClient.post<any>("/x5/wash", { dirty: false }).then((res) => { proc.apiRes = res; })
    .catch(() => {});
}

const carePopover = byId("care-popover");
const btnToggleCare = byId("btn-toggle-care");
const tierDrawer = byId("bath-tier-drawer");
btnToggleCare.onclick = () => carePopover.classList.toggle("open");

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  if (document.hidden || document.querySelector(".modal-backdrop.open")) { clock.getDelta(); return; }
  const dt = Math.min(clock.getDelta(), 0.10);
  const elapsed = clock.elapsedTime;
  if (mascotMixer) mascotMixer.update(dt);

  showerDoorAngle += (showerDoorTarget - showerDoorAngle) * Math.min(1, dt * 6.5);
  if (showerDoorPivot) showerDoorPivot.rotation.y = showerDoorAngle;

  stoolSlideT += (stoolSlideTarget - stoolSlideT) * Math.min(1, dt * 4.8);
  const sEase = stoolSlideT * stoolSlideT * (3 - 2 * stoolSlideT);
  vanityStepStool.position.lerpVectors(STOOL_PARKED, STOOL_ACTIVE, sEase);
  vanityStepStool.position.y = Math.sin(stoolSlideT * Math.PI) * 0.025;

  if (currentAction && ONE_SHOT_CLIPS.has(currentActionName) && !autoBlendingOut && !busyProcedure) {
    const dur = currentAction.getClip()?.duration || 1.5;
    if (currentAction.time >= Math.max(0.2, dur - 0.42)) {
      autoBlendingOut = true;
      playAnim(getBaseIdleName(), 0.55);
    }
  }

  // Short shortest-angle helper
  const lerpAngle = (cur: any, tgt: any, a: any) => {
    let d = (tgt - cur + Math.PI) % (Math.PI * 2);
    if (d < 0) d += Math.PI * 2;
    return cur + (d - Math.PI) * a;
  };

  let jumpY = 0;
  if (proc.active) {
    proc.phaseT += dt;
    const bp = activeBathRig?.bathProps;

    if (proc.phase === "walk_to" || proc.phase === "walk_back") {
      const list = proc.phase === "walk_to" ? proc.waypoints : proc.returnWaypoints;
      const wp = list[proc.wpIdx] || POS_HOME;
      const dx = wp.x - mascotPivot.position.x;
      const dz = wp.z - mascotPivot.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = 2.65;
      if (dist > 0.04) {
        const step = Math.min(dist, speed * dt);
        mascotPivot.position.x += (dx / dist) * step;
        mascotPivot.position.z += (dz / dist) * step;
        proc.baseY += (wp.y - proc.baseY) * Math.min(1, dt * 8);
        const walkYaw = Math.atan2(dx, dz);
        mascotPivot.rotation.y = lerpAngle(mascotPivot.rotation.y, walkYaw, Math.min(1, dt * 10));
        proc.walkCycle += dt * 11.5;
        jumpY = Math.abs(Math.sin(proc.walkCycle)) * 0.055;
        mascotPivot.rotation.z = Math.sin(proc.walkCycle) * 0.045;
        if (activeBathRig) applyWalkArmPose(activeBathRig, 1.0, proc.walkCycle);
      } else {
        mascotPivot.position.x = wp.x;
        mascotPivot.position.z = wp.z;
        proc.baseY = wp.y;
        proc.wpIdx += 1;
        if (proc.phase === "walk_to") {
          if (proc.kind === "shower" && proc.wpIdx === 1) {
            proc.phase = "door_open";
            proc.phaseT = 0;
            showerDoorTarget = -1.85;
            playAnim("x5-idle-01", 0.2);
          } else if (proc.wpIdx >= list.length) {
            if (proc.kind === "foam" || proc.kind === "teeth") {
              proc.phase = "step_up";
              proc.phaseT = 0;
              stoolSlideTarget = 1;
              playAnim("x5-idle-01", 0.2);
            } else {
              if (proc.kind === "shower") showerDoorTarget = 0;
              proc.phase = "perform";
              proc.phaseT = 0;
              proc.nextFxAt = 0.25;
              if (proc.kind === "shower") {
                rainGroup.visible = true;
                setBathWearablesHidden(activeBathRig, { hideHat: true, hideAcc: true });
                playSfx("shower");
              }
              if (bp) {
                bp.headFoamGroup.visible = false;
                bp.shampooGroup.visible = proc.kind === "shower";
                bp.bodyFoamGroup.visible = proc.kind === "shower";
                bp.mouthFoamGroup.visible = false;
              }
            }
          }
        } else {
          if (proc.kind === "shower" && proc.wpIdx >= 1) showerDoorTarget = 0;
          if (proc.wpIdx >= list.length) {
            proc.active = false;
            proc.phase = "idle";
            proc.kind = null;
            busyProcedure = false;
            stoolSlideTarget = 0;
            showerDoorTarget = 0;
            mascotPivot.position.copy(POS_HOME);
            proc.baseY = POS_HOME.y;
            mascotPivot.rotation.z = 0;
            playAnim("x5-idle-01", 0.45);
          }
        }
      }
    } else if (proc.phase === "door_open") {
      showerDoorTarget = -1.85;
      mascotPivot.rotation.y = lerpAngle(mascotPivot.rotation.y, Math.PI - 0.12, Math.min(1, dt * 8));
      mascotPivot.rotation.z = 0;
      if (proc.phaseT >= 0.85) {
        proc.phase = "walk_to";
        proc.phaseT = 0;
        proc.walkCycle = 0;
      }
    } else if (proc.phase === "step_up") {
      stoolSlideTarget = 1;
      const hopDur = 0.62;
      const readyT = Math.max(0, proc.phaseT - (stoolSlideT < 0.85 ? 0.12 : 0));
      const k = Math.min(1, readyT / hopDur);
      mascotPivot.position.x = POS_SINK_APPROACH.x + (POS_SINK_STOOL.x - POS_SINK_APPROACH.x) * k;
      mascotPivot.position.z = POS_SINK_APPROACH.z + (POS_SINK_STOOL.z - POS_SINK_APPROACH.z) * k;
      proc.baseY = POS_SINK_APPROACH.y + (POS_SINK_STOOL.y - POS_SINK_APPROACH.y) * k;
      jumpY = Math.sin(k * Math.PI) * 0.24;
      mascotPivot.rotation.y = lerpAngle(mascotPivot.rotation.y, proc.performYaw, Math.min(1, dt * 10));
      mascotPivot.rotation.z = 0;
      if (k >= 1) {
        mascotPivot.position.x = POS_SINK_STOOL.x;
        mascotPivot.position.z = POS_SINK_STOOL.z;
        proc.baseY = POS_SINK_STOOL.y;
        jumpY = 0;
        proc.phase = "perform";
        proc.phaseT = 0;
        proc.nextFxAt = 0.25;
        faucetWaterGroup.visible = true;
        if (proc.kind === "foam") {
          setBathWearablesHidden(activeBathRig, { hideHat: true, hideAcc: true });
          playSfx("wash");
        } else if (proc.kind === "teeth") {
          playSfx("teeth");
        }
        if (bp) {
          bp.headFoamGroup.visible = proc.kind === "foam";
          bp.mouthFoamGroup.visible = proc.kind === "teeth";
        }
        toothbrushGroup.visible = proc.kind === "teeth";
      }
    } else if (proc.phase === "perform") {
      mascotPivot.rotation.y = lerpAngle(mascotPivot.rotation.y, proc.performYaw, Math.min(1, dt * 8));
      mascotPivot.rotation.z = Math.sin(elapsed * 2.1) * 0.015;

      const pIn = Math.min(1, proc.phaseT / 0.25);
      const pOut = proc.phaseT > proc.performDur - 0.25 ? Math.max(0, (proc.performDur - proc.phaseT) / 0.25) : 1;
      const poseW = Math.min(pIn, pOut);
      if (activeBathRig && poseW > 0.01) applyBathroomPose(activeBathRig, proc.kind, poseW, proc.phaseT);

      if (bp) {
        if (bp.headFoamGroup.visible) {
          for (const b of bp.faceFoamPuffs) {
            const w = Math.sin(elapsed * 4.5 + b.userData.phase);
            b.scale.setScalar(0.92 + w * 0.14);
          }
        }
        if (bp.shampooGroup.visible) {
          for (const p of bp.crownPuffs) {
            const w = Math.sin(elapsed * 4.8 + p.userData.phase);
            p.position.y = p.userData.baseY + w * 0.010;
            p.scale.setScalar(0.92 + w * 0.12);
          }
        }
        if (bp.mouthFoamGroup.visible) {
          for (const p of bp.mouthFoamPuffs) {
            const w = Math.sin(elapsed * 7.0 + p.userData.phase);
            p.scale.setScalar(0.88 + w * 0.18);
          }
        }
      }

      if (proc.kind === "teeth" && bp?.mouthTarget) {
        toothbrushGroup.visible = true;
        mascotPivot.updateMatrixWorld(true);
        const mPos = new THREE.Vector3();
        bp.mouthTarget.getWorldPosition(mPos);
        const rightAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(mascotPivot.quaternion).normalize();
        const upAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(mascotPivot.quaternion).normalize();
        const fwdAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(mascotPivot.quaternion).normalize();
        const sweep = Math.sin(proc.phaseT * 14.0) * 0.034;
        const brushTipTarget = mPos.clone().addScaledVector(rightAxis, sweep).addScaledVector(fwdAxis, 0.026);
        let palmPos: THREE.Vector3;
        if (activeBathRig?.handL) {
          palmPos = new THREE.Vector3();
          activeBathRig.handL.getWorldPosition(palmPos);
          // Shift cleanly into front center of white mitten so cheek sphere never clips brush shaft
          palmPos.addScaledVector(fwdAxis, 0.022).addScaledVector(upAxis, 0.018);
        } else {
          palmPos = brushTipTarget.clone().addScaledVector(rightAxis, 0.26).addScaledVector(fwdAxis, 0.05).addScaledVector(upAxis, -0.02);
        }
        const span = Math.max(0.14, palmPos.distanceTo(brushTipTarget));
        toothbrushGroup.scale.set(1, 1, Math.min(2.05, Math.max(0.75, span / 0.214)));
        toothbrushGroup.position.copy(palmPos);
        toothbrushGroup.lookAt(brushTipTarget);
        // Roll +90deg around +Z so bristles turn inward (-X -> -fwd) flat onto teeth/mouth
        toothbrushGroup.rotateZ(Math.PI * 0.48);
        toothbrushGroup.updateMatrixWorld(true);

        const rearCap = new THREE.Vector3(0, 0, -0.022).applyMatrix4(toothbrushGroup.matrixWorld);
        const bristlePos = new THREE.Vector3(0, 0.014, 0.214).applyMatrix4(toothbrushGroup.matrixWorld);
        const eyeAnchor = activeBathRig?.headMount
          ? new THREE.Vector3(0, 0.018, 0.36).applyMatrix4(activeBathRig.headMount.matrixWorld)
          : mPos.clone().add(new THREE.Vector3(0, 0.13, 0));
        camera.updateMatrixWorld();
        const midScreen = mPos.clone().lerp(palmPos, 0.45).project(camera);
        const screenX = Math.round((midScreen.x * 0.5 + 0.5) * window.innerWidth);
        const screenY = Math.round((-midScreen.y * 0.5 + 0.5) * window.innerHeight);
        (window as any).__x5TeethDebug = {
          palmY: Number(palmPos.y.toFixed(3)),
          rearCapDistToPalm: Number(rearCap.distanceTo(palmPos).toFixed(3)),
          bristleY: Number(bristlePos.y.toFixed(3)),
          mouthY: Number(mPos.y.toFixed(3)),
          eyeY: Number(eyeAnchor.y.toFixed(3)),
          bristleDistToMouth: Number(bristlePos.distanceTo(brushTipTarget).toFixed(3)),
          screenX,
          screenY,
        };
      } else if (proc.kind === "shower" && activeBathRig?.headMount && activeBathRig?.handL && activeBathRig?.handR) {
        mascotPivot.updateMatrixWorld(true);
        const headPos = new THREE.Vector3();
        const handLPos = new THREE.Vector3();
        const handRPos = new THREE.Vector3();
        activeBathRig.headMount.getWorldPosition(headPos);
        activeBathRig.handL.getWorldPosition(handLPos);
        activeBathRig.handR.getWorldPosition(handRPos);
        const handLDistFromHead = Number(handLPos.distanceTo(headPos).toFixed(3));
        const handRDistFromHead = Number(handRPos.distanceTo(headPos).toFixed(3));
        camera.updateMatrixWorld();
        const torsoScreen = headPos.clone().add(new THREE.Vector3(0, -0.22, 0)).project(camera);
        (window as any).__x5ShowerDebug = {
          handLDistFromHead,
          handRDistFromHead,
          handsVisibleOutsideHead: handLDistFromHead >= 0.36 && handRDistFromHead >= 0.36,
          screenX: Math.round((torsoScreen.x * 0.5 + 0.5) * window.innerWidth),
          screenY: Math.round((-torsoScreen.y * 0.5 + 0.5) * window.innerHeight),
        };
      }

      if (proc.phaseT >= proc.nextFxAt && proc.phaseT < proc.performDur - 0.5) {
        proc.nextFxAt += 0.95;
        const fxMap: Record<string, string[]> = {
          foam: ["🫧", "💦"],
          shower: ["🚿", "🫧"],
          teeth: ["🪥", "✨"],
        };
        spawnFx(fxMap[proc.kind] || ["✨"], 3);
      }

      if (proc.phaseT >= proc.performDur) {
        proc.phase = "celebrate";
        proc.phaseT = 0;
        faucetWaterGroup.visible = false;
        rainGroup.visible = false;
        hideAllBathProps(activeBathRig);
        resetHeadPose(activeBathRig);
        setBathWearablesHidden(activeBathRig, { hideHat: false, hideAcc: false });
        if (proc.apiRes?.data?.x5) x5State = proc.apiRes.data.x5;
        else x5State.cleanliness = 100;
        syncHUD();
        void shell?.refreshState?.();
        playAnim("x5-wash-sparkle", 0.25);
        spawnFx(["✨", "💚", "🫧"], 6);
        showSpeech("Чистота 100%! +15 баллов X5 ✨", 2800);
      }
    } else if (proc.phase === "celebrate") {
      jumpY = proc.phaseT < 0.85 ? Math.sin((proc.phaseT / 0.85) * Math.PI) * 0.22 : 0;
      if (proc.phaseT >= 1.05) {
        if (proc.returnWaypoints.length === 0) {
          proc.active = false;
          proc.phase = "idle";
          proc.kind = null;
          busyProcedure = false;
          stoolSlideTarget = 0;
          showerDoorTarget = 0;
          mascotPivot.rotation.z = 0;
          playAnim("x5-idle-01", 0.45);
        } else if (proc.kind === "foam" || proc.kind === "teeth") {
          proc.phase = "step_down";
          proc.phaseT = 0;
          playAnim("x5-idle-01", 0.2);
        } else if (proc.kind === "shower") {
          proc.phase = "door_exit";
          proc.phaseT = 0;
          showerDoorTarget = -1.85;
          playAnim("x5-idle-01", 0.2);
        } else {
          proc.phase = "walk_back";
          proc.phaseT = 0;
          proc.wpIdx = 0;
          proc.walkCycle = 0;
          playAnim("x5-idle-01", 0.25);
        }
      }
    } else if (proc.phase === "step_down") {
      const k = Math.min(1, proc.phaseT / 0.55);
      mascotPivot.position.x = POS_SINK_STOOL.x + (POS_SINK_APPROACH.x - POS_SINK_STOOL.x) * k;
      mascotPivot.position.z = POS_SINK_STOOL.z + (POS_SINK_APPROACH.z - POS_SINK_STOOL.z) * k;
      proc.baseY = POS_SINK_STOOL.y * (1 - k);
      jumpY = Math.sin(k * Math.PI) * 0.20;
      mascotPivot.rotation.y = lerpAngle(mascotPivot.rotation.y, Math.PI / 2, Math.min(1, dt * 8));
      if (k >= 1) {
        mascotPivot.position.x = POS_SINK_APPROACH.x;
        mascotPivot.position.z = POS_SINK_APPROACH.z;
        proc.baseY = 0;
        jumpY = 0;
        stoolSlideTarget = 0;
        proc.phase = "walk_back";
        proc.phaseT = 0;
        proc.wpIdx = 0;
        proc.walkCycle = 0;
        playAnim("x5-idle-01", 0.25);
      }
    } else if (proc.phase === "door_exit") {
      showerDoorTarget = -1.85;
      mascotPivot.rotation.y = lerpAngle(mascotPivot.rotation.y, 0.0, Math.min(1, dt * 8));
      if (proc.phaseT >= 0.65) {
        proc.phase = "walk_back";
        proc.phaseT = 0;
        proc.wpIdx = 0;
        proc.walkCycle = 0;
        playAnim("x5-idle-01", 0.25);
      }
    }
    mascotPivot.position.y = proc.baseY + jumpY;
  } else {
    const desiredYaw = MASCOT_BASE_YAW + pointer.nx * 0.18 + Math.sin(elapsed * 0.85) * 0.035;
    mascotPivot.rotation.y = lerpAngle(mascotPivot.rotation.y, desiredYaw, Math.min(1, dt * 3.0));
    mascotPivot.rotation.z = Math.sin(elapsed * 1.35) * 0.012;
    mascotPivot.position.lerp(POS_HOME, Math.min(1, dt * 5.0));
  }

  if (dustGroup.visible) {
    for (const m of dustMotes) {
      const a = m.userData.ang + elapsed * m.userData.speed;
      m.position.x = Math.cos(a) * m.userData.rad;
      m.position.z = Math.sin(a) * m.userData.rad;
      m.position.y = m.userData.baseY + Math.sin(elapsed * 2 + m.userData.ang) * 0.03;
    }
  }
  // Animate faucet water stream + basin ripples
  if (faucetWaterGroup.visible) {
    const pulse = 1.0 + Math.sin(elapsed * 28) * 0.12;
    faucetStream.scale.set(pulse, 1, pulse);
    for (const rp of basinRipples) {
      const t = (elapsed * 1.6 + rp.userData.phase) % 1.0;
      rp.scale.setScalar(0.6 + t * 2.2);
      (rp as any).material.opacity = (1 - t) * 0.65;
    }
  }
  // Animate 90 rain streaks + tray splash ripples + rising warm steam!
  if (rainGroup.visible) {
    for (const d of rainDrops) {
      d.position.y -= dt * d.userData.speed;
      if (d.position.y < 0.09) d.position.y = 2.15;
    }
    for (const rp of trayRipples) {
      const t = (elapsed * 1.9 + rp.userData.phase) % 1.0;
      rp.scale.setScalar(0.4 + t * 2.2);
      (rp as any).material.opacity = (1 - t) * 0.55;
    }
    for (const st of steamPuffs) {
      const p = (elapsed * 0.28 + st.userData.phase) % 1.0;
      st.position.set(st.userData.ox + Math.sin(elapsed + p * 4) * 0.04, 0.35 + p * 1.75, st.userData.oz);
      st.scale.setScalar(0.65 + p * 0.85);
      (st as any).material.opacity = Math.sin(p * Math.PI) * 0.18;
    }
  }

  const p = camMetrics.portrait;
  if (proc.active) {
    const isStationOrApproach = ["walk_to", "door_open", "step_up", "perform", "celebrate", "step_down", "door_exit"].includes(proc.phase);
    let deskPan = 0;
    let deskZoom = 0;
    let deskYOff = 0;
    if (isStationOrApproach) {
      if (proc.kind === "foam" || proc.kind === "teeth") {
        deskPan = -1.25;
        deskZoom = -0.82;
        deskYOff = 0.30;
      } else if (proc.kind === "shower") {
        deskPan = 1.15;
        deskZoom = -0.45;
        deskYOff = 0.08;
      }
    }

    let mobPan = 0;
    let mobLookX = 0;
    let mobLookZ = CAM_TARGET.z;
    let mobZoom = 0;
    let mobYOff = 0;

    if (proc.phase === "walk_to") {
      const biasX = proc.kind === "shower" ? 0.06 : -0.10;
      mobLookX = mascotPivot.position.x + biasX;
      mobPan = mobLookX * 0.84;
      mobLookZ = THREE.MathUtils.lerp(CAM_TARGET.z, mascotPivot.position.z, 0.75);
      mobZoom = proc.kind === "shower" ? -1.85 : -1.95;
      mobYOff = proc.kind === "shower" ? 0.06 : 0.22;
    } else if (proc.phase === "walk_back") {
      const distHome = Math.hypot(mascotPivot.position.x - POS_HOME.x, mascotPivot.position.z - POS_HOME.z);
      const backW = Math.min(1, distHome / 1.4);
      mobLookX = mascotPivot.position.x * backW;
      mobPan = mobLookX * 0.84;
      mobLookZ = THREE.MathUtils.lerp(CAM_TARGET.z, mascotPivot.position.z, backW * 0.6);
      mobZoom = -1.60 * backW;
      mobYOff = 0.10 * backW;
    } else if (proc.kind === "foam" || proc.kind === "teeth") {
      const stationX = POS_SINK_STOOL.x - 0.12;
      mobLookX = THREE.MathUtils.lerp(mascotPivot.position.x - 0.12, stationX, 0.7);
      mobPan = mobLookX * 0.82;
      mobLookZ = POS_SINK_STOOL.z;
      mobZoom = -3.05;
      mobYOff = 0.42;
    } else if (proc.kind === "shower") {
      const stationX = POS_SHOWER_IN.x;
      mobLookX = THREE.MathUtils.lerp(mascotPivot.position.x, stationX, 0.7);
      mobPan = mobLookX * 0.85;
      mobLookZ = POS_SHOWER_IN.z;
      mobZoom = -2.95;
      mobYOff = 0.10;
    }

    camPan.target = THREE.MathUtils.lerp(deskPan, mobPan, p);
    camPan.zoomTarget = THREE.MathUtils.lerp(deskZoom, mobZoom, p);
    camPan.yOffsetTarget = THREE.MathUtils.lerp(deskYOff, mobYOff, p);
    camPan.lookXTarget = (mobLookX - (CAM_TARGET.x + mobPan * 0.92)) * p;
    camPan.lookZTarget = (mobLookZ - CAM_TARGET.z) * p;
  } else if (!camPan.dragging) {
    camPan.target = 0;
    camPan.zoomTarget = 0;
    camPan.yOffsetTarget = 0;
    camPan.lookXTarget = 0;
    camPan.lookZTarget = 0;
    if (Math.abs(camPan.vel) > 0.0004) {
      camPan.target = clampPan(camPan.target + camPan.vel);
      camPan.vel *= Math.pow(0.08, dt * 3.0);
    }
  }
  camPan.current += (camPan.target - camPan.current) * Math.min(1, dt * 5.2);
  camPan.zoomCurrent += (camPan.zoomTarget - camPan.zoomCurrent) * Math.min(1, dt * 5.0);
  camPan.yOffsetCurrent += (camPan.yOffsetTarget - camPan.yOffsetCurrent) * Math.min(1, dt * 5.0);
  camPan.lookXCurrent += (camPan.lookXTarget - camPan.lookXCurrent) * Math.min(1, dt * 5.2);
  camPan.lookZCurrent += (camPan.lookZTarget - camPan.lookZCurrent) * Math.min(1, dt * 5.0);

  const desiredX = CAM_BASE.x + camPan.current + pointer.nx * 0.08;
  const desiredY = CAM_BASE.y - pointer.ny * 0.04 + camPan.yOffsetCurrent * 0.35;
  const desiredZ = camMetrics.baseZ + camPan.zoomCurrent;
  camera.position.x += (desiredX - camera.position.x) * Math.min(1, dt * 5.0);
  camera.position.y += (desiredY - camera.position.y) * Math.min(1, dt * 3.5);
  camera.position.z += (desiredZ - camera.position.z) * Math.min(1, dt * 5.0);
  camera.lookAt(
    CAM_TARGET.x + camPan.current * 0.92 + camPan.lookXCurrent,
    CAM_TARGET.y + camPan.yOffsetCurrent * 0.25,
    CAM_TARGET.z + camPan.lookZCurrent,
  );

  renderer?.render(scene, camera);
}

window.addEventListener("resize", () => {
  camMetrics = getCameraMetrics();
  applyMobileBathroomLayout(camMetrics.portrait);
  camPan.target = clampPan(camPan.target);
  camera.fov = camMetrics.fov;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer?.setSize(window.innerWidth, window.innerHeight);
});

window.__x5Ready = () => Boolean((!renderer || activeBathRig) && x5State?.wardrobe);

let bootBathGender = "male";
try {
  const savedRoot = safeStorageGet("x5_vyruchaem_state_v2");
  if (savedRoot) {
    const parsed = JSON.parse(savedRoot);
    if (parsed?.gender === "female") bootBathGender = "female";
    if (parsed?.x5?.wardrobe?.equipped) {
      x5State.wardrobe = parsed.x5.wardrobe;
    }
  }
} catch {}
const initialBathMascotPromise = renderer ? loadMascot(bootBathGender).catch(console.error) : Promise.resolve();

const shell = await initX5Shell({
  activePage: "bathroom",
  onInteriorClick: (action) => {
    if (action === "close") tierDrawer.classList.remove("open");
    else tierDrawer.classList.toggle("open");
  },
  onGenderChange: (g) => loadMascot(g),
  onWardrobeChange: async (w) => {
    if (activeBathRig) await applyWardrobeToRig(activeBathRig, w?.equipped);
  },
  onStateSync: async (st) => {
    x5State = st.x5;
    if (activeBathRig) await applyWardrobeToRig(activeBathRig, x5State?.wardrobe?.equipped);
    syncHUD();
  },
});
x5State = shell.getState().x5;
if (renderer) {
  requestAnimationFrame(animate);
  void initialBathMascotPromise.then(() => {
    const g = shell.getState().gender;
    if (g !== bootBathGender) return loadMascot(g);
    if (activeBathRig) return applyWardrobeToRig(activeBathRig, x5State?.wardrobe?.equipped);
    return undefined;
  }).catch(console.error);
}

byId("act-foam").onclick = () => { carePopover.classList.remove("open"); runProcedure("foam"); };
byId("act-shower").onclick = () => { carePopover.classList.remove("open"); runProcedure("shower"); };
byId("act-teeth").onclick = () => { carePopover.classList.remove("open"); runProcedure("teeth"); };

btnBase.onclick = () => { applyTier("base"); playAnim("x5-admire-room"); showSpeech("Базовая аккуратная 3D-ванная 🏠", 2200); };
btnCozy.onclick = () => { applyTier("cozy"); playAnim("x5-admire-room"); showSpeech("Добавили табурет с полотенцами и корзину! ✨", 2200); };
btnFull.onclick = () => { applyTier("full"); playAnim("x5-admire-room"); showSpeech("Вау, теперь есть и 3D-ванна! 🛁", 2400); };